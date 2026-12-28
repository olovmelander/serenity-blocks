/* eslint-disable import/first */

import {
    afterEach,
    beforeEach,
    describe,
    expect,
    it,
    vi,
} from 'vitest';

vi.mock('../../src/rendering/phaser/board-juice.js', () => ({
    BoardJuice: class BoardJuice {
        destroy() {}
    },
}));

import { OdysseyMode } from '../../src/core/game-modes/OdysseyMode.js';
import { LevelRegistry } from '../../src/core/odyssey/LevelRegistry.js';
import { OdysseyBoardController } from '../../src/rendering/odyssey/OdysseyBoardController.js';

function createClassList(element) {
    const getTokens = () => element.className.split(/\s+/).filter(Boolean);
    const setTokens = (tokens) => {
        element.className = Array.from(new Set(tokens)).join(' ');
    };

    return {
        add(...tokens) {
            setTokens([...getTokens(), ...tokens]);
        },
        remove(...tokens) {
            const removals = new Set(tokens);
            setTokens(getTokens().filter((token) => !removals.has(token)));
        },
        toggle(token, force) {
            const hasToken = getTokens().includes(token);
            const shouldAdd = force ?? !hasToken;
            if (shouldAdd) {
                this.add(token);
                return true;
            }

            this.remove(token);
            return false;
        },
        contains(token) {
            return getTokens().includes(token);
        },
    };
}

function matchesSelector(element, selector) {
    const action = /^\[data-flow-action=['"]([^'"]+)['"]\]$/.exec(selector)?.[1];
    if (action) return element.dataset.flowAction === action;
    if (selector.startsWith('#')) {
        return element.id === selector.slice(1);
    }

    if (selector.startsWith('.')) {
        return element.classList.contains(selector.slice(1));
    }

    return false;
}

function querySelectorInTree(root, selector) {
    for (const child of root.children) {
        if (matchesSelector(child, selector)) {
            return child;
        }

        const nested = querySelectorInTree(child, selector);
        if (nested) {
            return nested;
        }
    }

    return null;
}

function createDomHarness() {
    const elementsById = new Map();
    let documentRef = null;

    const registerTree = (node) => {
        if (node.id) {
            elementsById.set(node.id, node);
        }

        node.children.forEach((child) => registerTree(child));
    };

    const unregisterTree = (node) => {
        if (node.id) {
            elementsById.delete(node.id);
        }

        node.children.forEach((child) => unregisterTree(child));
    };

    const createElement = (tagName) => {
        const element = {
            tagName: tagName.toUpperCase(),
            ownerDocument: null,
            children: [],
            parentNode: null,
            style: { setProperty(name, value) { this[name] = value; } },
            dataset: {},
            attributes: new Map(),
            eventListeners: new Map(),
            className: '',
            id: '',
            textContent: '',
            disabled: false,
            _innerHTML: '',
            appendChild(child) {
                child.parentNode = this;
                child.ownerDocument = documentRef;
                this.children.push(child);
                registerTree(child);
                return child;
            },
            removeChild(child) {
                const index = this.children.indexOf(child);
                if (index >= 0) {
                    this.children.splice(index, 1);
                    unregisterTree(child);
                    child.parentNode = null;
                }
                return child;
            },
            remove() {
                this.parentNode?.removeChild?.(this);
            },
            focus() { documentRef.activeElement = this; },
            setAttribute(name, value) {
                const normalized = String(value);
                this.attributes.set(name, normalized);
                if (name === 'id') {
                    this.id = normalized;
                    registerTree(this);
                } else if (name === 'class') {
                    this.className = normalized;
                }
            },
            getAttribute(name) {
                if (name === 'id') return this.id || null;
                if (name === 'class') return this.className || null;
                return this.attributes.get(name) ?? null;
            },
            addEventListener(type, handler) {
                const handlers = this.eventListeners.get(type) || [];
                handlers.push(handler);
                this.eventListeners.set(type, handlers);
            },
            removeEventListener(type, handler) {
                const handlers = this.eventListeners.get(type) || [];
                this.eventListeners.set(type, handlers.filter((entry) => entry !== handler));
            },
            dispatchEvent(event) {
                const handlers = this.eventListeners.get(event.type) || [];
                handlers.forEach((handler) => handler(event));
            },
            click() {
                this.dispatchEvent({
                    type: 'click',
                    preventDefault() {},
                    stopPropagation() {},
                    target: this,
                });
            },
            querySelector(selector) {
                return querySelectorInTree(this, selector);
            },
        };

        Object.defineProperty(element, 'classList', {
            value: createClassList(element),
        });

        Object.defineProperty(element, 'isConnected', {
            get() {
                return !!this.parentNode;
            },
        });

        Object.defineProperty(element, 'innerHTML', {
            get() {
                return this._innerHTML;
            },
            set(html) {
                this._innerHTML = html;
                this.children.slice().forEach((child) => this.removeChild(child));

                const tagRegex = /<([a-z0-9-]+)([^>]*)>/gi;
                let match = tagRegex.exec(html);
                while (match) {
                    const [, childTag, attrs] = match;
                    const child = createElement(childTag);
                    const idMatch = attrs.match(/id="([^"]+)"/i);
                    const classMatch = attrs.match(/class="([^"]+)"/i);
                    if (idMatch) {
                        child.id = idMatch[1];
                    }
                    if (classMatch) {
                        child.className = classMatch[1];
                    }
                    this.appendChild(child);
                    match = tagRegex.exec(html);
                }
            },
        });

        return element;
    };

    const document = {
        hidden: false,
        hasFocus: () => true,
        eventListeners: new Map(),
        createElement(tagName) {
            const element = createElement(tagName);
            element.ownerDocument = document;
            return element;
        },
        getElementById(id) {
            return elementsById.get(id) || null;
        },
        querySelector(selector) {
            return querySelectorInTree(this.body, selector) || querySelectorInTree(this.head, selector);
        },
        addEventListener(type, handler) {
            if (!this.eventListeners.has(type)) this.eventListeners.set(type, new Set());
            this.eventListeners.get(type).add(handler);
        },
        removeEventListener(type, handler) { this.eventListeners.get(type)?.delete(handler); },
        dispatchEvent(event) { this.eventListeners.get(event.type)?.forEach((handler) => handler(event)); },
    };
    documentRef = document;

    document.body = createElement('body');
    document.body.ownerDocument = document;
    document.head = createElement('head');
    document.head.ownerDocument = document;

    const window = {
        eventListeners: new Map(),
        document,
        settings: {},
        setTimeout,
        clearTimeout,
        addEventListener: document.addEventListener,
        removeEventListener: document.removeEventListener,
        dispatchEvent: document.dispatchEvent,
    };

    return {
        document,
        window,
    };
}

function createLevelConfig(rows = 20, overrides = {}) {
    return {
        id: 1,
        name: 'Test Level',
        chapter: 1,
        theme: {
            primary: 'forest',
            overlays: [],
        },
        modifiers: {
            active: [],
        },
        mechanics: {
            baseMode: 'standard',
            board: {
                columns: 10,
                rows,
                startingRows: 0,
            },
            speed: {
                startLevel: 1,
                levelProgression: true,
                fixedDropInterval: null,
            },
            pieces: {
                bagType: '7-bag',
                customSequence: null,
                holdEnabled: true,
                previewCount: 5,
            },
        },
        victory: {
            primary: {
                type: 'lines',
                target: 10,
            },
            failure: {
                type: 'top-out',
                value: null,
            },
            bonuses: [],
        },
        metadata: {
            description: 'Test',
            difficulty: 1,
            estimatedTime: 60,
            tip: 'Test',
        },
        ...overrides,
    };
}

function createMode() {
    vi.stubGlobal('localStorage', {
        getItem: vi.fn(() => null),
        setItem: vi.fn(),
        removeItem: vi.fn(),
    });

    const mode = new OdysseyMode({
        frameRateController: {
            isRunning: false,
            stopHybridLoop: vi.fn(),
        },
        soundManager: {},
    });
    mode.levelRegistry = new LevelRegistry();
    mode.odysseyState.levelRegistry = mode.levelRegistry;

    const boardScene = {
        syncFromGameState: vi.fn(),
        configureCamera: vi.fn(),
        updateCameraPosition: vi.fn(),
    };

    mode.currentLevelId = 1;
    mode.currentLevelConfig = createLevelConfig();
    mode._startPhaserBoardScene = vi.fn();
    mode._stopPhaserBoardScene = vi.fn();
    mode._getBoardScene = vi.fn(() => boardScene);
    mode._clearPhaserBoard = vi.fn();
    mode._refreshNextQueue = vi.fn();
    mode._updateStats = vi.fn();
    mode._initializeOdysseyHUD = vi.fn();
    mode._initializeMinimap = vi.fn();
    mode._cleanupOdysseyHUD = vi.fn();
    mode._cleanupMinimap = vi.fn();
    mode._applyInfinityLayout = vi.fn();
    mode._restoreInputs = vi.fn();
    mode._hookInputs = vi.fn();
    mode._startGameLoop = vi.fn();

    return {
        mode,
        boardScene,
    };
}

function deferredEntryGate() {
    let resolve;
    const promise = new Promise((settle) => { resolve = settle; });
    return { promise, resolve };
}

async function settleEntryTasks() {
    for (let index = 0; index < 10; index += 1) await Promise.resolve();
}

function createGuardedLaunchMode() {
    window.setTimeout = vi.fn(() => 1);
    window.clearTimeout = vi.fn();
    const { mode } = createMode();
    const level = createLevelConfig();
    const finished = deferredEntryGate();
    const driver = { callbacks: null };
    mode.odysseyState.isLevelUnlocked = vi.fn(() => true);
    mode.levelRegistry.resolveLevelPresentation = vi.fn(() => level);
    [
        '_captureBoardTrack', '_resetLevelMetrics', '_setTransitionMusicDuck',
        '_restoreTransitionMusicDuck', '_lockOdysseyBoardForLaunch', 'closeOdysseyNavigator',
        '_fadeBoardOverlayForLaunch', '_showLevelIntro', '_cleanupPreparedLevelStart',
        '_restoreBoardCameraAfterEntryAbort', '_restoreUIAfterTransitionAbort', '_cancelBoardParkTimer',
    ].forEach((method) => { mode[method] = vi.fn(); });
    mode._resolveJourneyEntryAnchor = vi.fn(() => ({}));
    mode._buildJourneyEntryPalette = vi.fn(() => ({}));
    [
        '_prefetchLevelAssets', '_prepareGameplayReveal', '_activateLevelThemeVisuals',
        'prepareLevelStart', '_waitForEntryRevealReadiness', '_applyBoardAudioPolicy', 'showLevelStartCue',
    ].forEach((method) => { mode[method] = vi.fn().mockResolvedValue(true); });
    mode._beginGameplayReveal = vi.fn();
    mode.beginLevelRun = vi.fn();
    mode.boardController = { pauseRendering: vi.fn(), resumeRendering: vi.fn() };
    mode.journeyEntryTransition = {
        play: vi.fn(({ callbacks }) => { driver.callbacks = callbacks; return finished.promise; }),
        abort: vi.fn(),
    };
    return {
        mode, driver, finished, level,
    };
}

function appendGameplayShell() {
    const gameContainer = document.createElement('div');
    gameContainer.id = 'single-player-container';
    gameContainer.style.visibility = 'visible';
    gameContainer.style.opacity = '1';
    document.body.appendChild(gameContainer);

    const phaserContainer = document.createElement('div');
    phaserContainer.id = 'phaser-game-container';
    phaserContainer.style.visibility = 'visible';
    phaserContainer.style.opacity = '1';
    document.body.appendChild(phaserContainer);

    const statsBar = document.createElement('div');
    statsBar.className = 'single-player-stats-bar';
    statsBar.style.visibility = 'visible';
    statsBar.style.opacity = '1';
    document.body.appendChild(statsBar);

    const bgContainer = document.createElement('div');
    bgContainer.className = 'background-container';
    bgContainer.style.opacity = '1';
    document.body.appendChild(bgContainer);

    return {
        bgContainer,
        gameContainer,
        phaserContainer,
        statsBar,
    };
}

describe('OdysseyMode level entry bootstrap', () => {
    let dom = null;

    beforeEach(() => {
        dom = createDomHarness();
        vi.stubGlobal('window', dom.window);
        vi.stubGlobal('document', dom.document);
    });

    afterEach(() => {
        dom = null;
        vi.unstubAllGlobals();
        vi.restoreAllMocks();
    });

    it('prepareLevelStart builds the first frame without starting timer, loop, or inputs', async () => {
        const { mode, boardScene } = createMode();

        const prepared = await mode.prepareLevelStart();

        expect(prepared).toBe(true);
        expect(mode.gameState).toBeTruthy();
        expect(mode.gameState.currentPiece).toBeTruthy();
        expect(mode.levelPrepared).toBe(true);
        expect(mode.levelRunStarted).toBe(false);
        expect(mode.entryPhase).toBe('prepared');
        expect(mode._startPhaserBoardScene).toHaveBeenCalledTimes(1);
        expect(boardScene.syncFromGameState).toHaveBeenCalled();
        expect(mode._hookInputs).not.toHaveBeenCalled();
        expect(mode.levelStartTime).toBeNull();
        expect(mode._startGameLoop).not.toHaveBeenCalled();
    });

    it('preserves a newer save when a cached map is left before its progress reload', async () => {
        const { mode } = createMode();
        const key = 'serenityBlocks_odysseyProgress';
        const progress = mode.odysseyState.getSaveData();
        progress.currentLevel = 2;
        progress.unlockedLevels = [1, 2];
        progress.statistics.totalScore = 43750;
        const before = JSON.stringify(progress);
        let disk = before;
        localStorage.getItem.mockImplementation((name) => (name === key ? disk : null));
        localStorage.setItem.mockImplementation((name, value) => {
            if (name === key) disk = value;
        });
        const pending = deferredEntryGate();
        mode._applyBoardAudioPolicy = vi.fn().mockReturnValue(pending.promise);
        mode._showOdysseyUI = vi.fn();
        mode._showBoardView = vi.fn().mockResolvedValue(true);
        const activation = mode.onActivate();
        await settleEntryTasks();
        expect(mode._applyBoardAudioPolicy).toHaveBeenCalledOnce();
        await mode.onDeactivate();
        pending.resolve();
        await activation;

        expect(disk).toBe(before);
        expect(mode._showOdysseyUI).not.toHaveBeenCalled();
        expect(mode._showBoardView).not.toHaveBeenCalled();
        expect(mode.odysseyState.sessionStartTime).toBeNull();
    });

    it('retires map input and settings synchronously before waiting for a running level', async () => {
        const { mode } = createMode();
        const stop = deferredEntryGate();
        const input = vi.fn();
        const settings = vi.fn();
        mode._disposeMapInput = input;
        mode._disposeMapSettings = settings;
        mode.isRunning = true;
        mode.onStop = vi.fn(async () => {
            await stop.promise;
            mode.isRunning = false;
        });

        const leaving = mode.onDeactivate();
        expect(mode.onStop).toHaveBeenCalledOnce();
        expect(input).toHaveBeenCalledOnce();
        expect(settings).toHaveBeenCalledOnce();
        expect(mode._disposeMapInput).toBeNull();
        expect(mode._disposeMapSettings).toBeNull();
        stop.resolve();
        await leaving;
        expect(settings).toHaveBeenCalledOnce();
    });

    it.each(['resolve', 'reject'])('keeps the next map when an old board build ends (%s)', async (result) => {
        const { mode } = createMode();
        const first = deferredEntryGate();
        const next = deferredEntryGate();
        const failure = new Error('abandoned build');
        mode._applyBoardAudioPolicy = vi.fn().mockResolvedValue();
        mode._showOdysseyUI = vi.fn();
        mode._dismissCinematicLoadingOverlay = vi.fn().mockResolvedValue();
        mode._offerFirstArrival = vi.fn();
        mode._showBoardView = vi.fn()
            .mockImplementationOnce(async () => {
                await first.promise;
                if (result === 'reject') throw failure;
                return false;
            })
            .mockReturnValueOnce(next.promise);

        const old = mode.onActivate();
        await vi.waitFor(() => expect(mode._showBoardView).toHaveBeenCalledOnce());
        await mode.onDeactivate();
        const current = mode.onActivate();
        await vi.waitFor(() => expect(mode._showBoardView).toHaveBeenCalledTimes(2));
        first.resolve();
        if (result === 'reject') await expect(old).rejects.toBe(failure);
        else await old;

        expect(mode.isActive).toBe(true);
        expect(mode.boardViewReadyPromise).toBe(next.promise);
        expect(mode._offerFirstArrival).not.toHaveBeenCalled();
        expect(mode._dismissCinematicLoadingOverlay).not.toHaveBeenCalled();
        next.resolve(true);
        await current;
        expect(mode._offerFirstArrival).toHaveBeenCalledOnce();
        await mode.onDeactivate();
    });

    it.each([false, true])('saves a finished visit once, with a retry after a failed write (%s)', async (fail) => {
        const { mode } = createMode();
        mode._applyBoardAudioPolicy = vi.fn().mockResolvedValue();
        mode._showOdysseyUI = vi.fn();
        mode._showBoardView = vi.fn().mockResolvedValue(true);
        const key = 'serenityBlocks_odysseyProgress';
        let attempts = 0;
        const writes = [];
        localStorage.setItem.mockImplementation((name, value) => {
            if (name !== key) return;
            attempts += 1;
            if (fail && attempts === 1) throw new Error('storage temporarily unavailable');
            writes.push(JSON.parse(value));
        });
        await mode.onActivate();
        mode.odysseyState.statistics.totalScore = 43750;
        mode.odysseyState.sessionStartTime -= 2000;
        await mode.onDeactivate();

        expect(attempts).toBe(fail ? 2 : 1);
        expect(writes).toHaveLength(1);
        expect(writes[0].statistics.totalScore).toBe(43750);
        expect(writes[0].statistics.totalPlayTime).toBeGreaterThanOrEqual(2);
        expect(mode.odysseyState.hasUnsavedProgress).toBe(false);
    });

    it('awaits board view readiness during activation', async () => {
        const { mode } = createMode();
        let resolveBoardView;
        const boardViewPromise = new Promise((resolve) => {
            resolveBoardView = resolve;
        });

        mode._captureBoardTrack = vi.fn();
        mode._applyBoardAudioPolicy = vi.fn().mockResolvedValue();
        mode._showOdysseyUI = vi.fn();
        mode._showBoardView = vi.fn().mockReturnValue(boardViewPromise);
        mode.odysseyState.load = vi.fn();
        mode.odysseyState.startSession = vi.fn();
        mode.journeyEntryTransition = {};
        mode.journeyReturnTransition = {};

        let settled = false;
        const activationPromise = mode.onActivate().then(() => {
            settled = true;
        });

        // onActivate now yields a real paint (waitForCinematicLoadingOverlayPresented)
        // so the loading overlay is on-screen before the board build; that resolves on
        // a macrotask, so flush macrotasks until the build kicks off (bounded).
        for (let i = 0; i < 5 && mode._showBoardView.mock.calls.length === 0; i += 1) {
            await new Promise((resolve) => setTimeout(resolve, 0));
        }

        expect(mode._showBoardView).toHaveBeenCalledTimes(1);
        expect(mode.boardViewReadyPromise).toBe(boardViewPromise);
        expect(settled).toBe(false);

        resolveBoardView(true);
        await activationPromise;

        expect(settled).toBe(true);
        expect(mode.boardViewReadyPromise).toBeNull();
        expect(mode.isActive).toBe(true);
    });

    it('fails activation cleanly when the Odyssey board cannot initialize', async () => {
        const { mode } = createMode();
        const boardError = new Error('board init failed');

        mode._captureBoardTrack = vi.fn();
        mode._applyBoardAudioPolicy = vi.fn().mockResolvedValue();
        mode._showOdysseyUI = vi.fn();
        mode._showBoardView = vi.fn().mockRejectedValue(boardError);
        mode._disposeOdysseyBoard = vi.fn();
        mode._dismissCinematicLoadingOverlay = vi.fn().mockResolvedValue();
        mode.odysseyState.load = vi.fn();
        mode.odysseyState.startSession = vi.fn();
        mode.journeyEntryTransition = {};
        mode.journeyReturnTransition = {};

        await expect(mode.onActivate()).rejects.toThrow('board init failed');

        expect(mode._disposeOdysseyBoard).toHaveBeenCalledTimes(1);
        expect(mode._dismissCinematicLoadingOverlay).toHaveBeenCalledTimes(1);
        expect(mode.boardViewReadyPromise).toBeNull();
        expect(mode.isActive).toBe(false);
    });

    it('beginLevelRun starts inputs, timer, and loop only once after preparation', async () => {
        const { mode } = createMode();
        await mode.prepareLevelStart();

        expect(mode.beginLevelRun()).toBe(true);
        expect(mode._hookInputs).toHaveBeenCalledTimes(1);
        const clockStart = mode.levelStartTime;
        expect(clockStart).toBeGreaterThan(0);
        expect(mode._startGameLoop).toHaveBeenCalledTimes(1);
        expect(mode.levelRunStarted).toBe(true);
        expect(mode.entryPhase).toBe('running');
        expect(mode.beginLevelRun()).toBe(false);
        expect(mode._hookInputs).toHaveBeenCalledTimes(1);
        expect(mode.levelStartTime).toBe(clockStart);
        expect(mode._startGameLoop).toHaveBeenCalledTimes(1);
    });

    it('enterLevel starts gameplay only after the playable callback', async () => {
        window.settings = { effectQuality: 'High' };
        window.setTimeout = vi.fn(() => 1);
        window.clearTimeout = vi.fn();

        const { mode } = createMode();
        const levelConfig = createLevelConfig();
        const order = [];

        mode.odysseyState.isLevelUnlocked = vi.fn(() => true);
        mode.levelRegistry.resolveLevelPresentation = vi.fn(() => levelConfig);
        mode._captureBoardTrack = vi.fn();
        mode._resetLevelMetrics = vi.fn();
        mode._resolveJourneyEntryAnchor = vi.fn(() => ({ x: 0.5, y: 0.5, worldPosition: null }));
        mode._buildJourneyEntryPalette = vi.fn(() => ({}));
        mode._prefetchLevelAssets = vi.fn().mockResolvedValue(true);
        mode._setTransitionMusicDuck = vi.fn();
        mode._restoreTransitionMusicDuck = vi.fn();
        mode._prepareGameplayReveal = vi.fn().mockResolvedValue(true);
        mode._activateLevelThemeVisuals = vi.fn().mockResolvedValue(true);
        mode.prepareLevelStart = vi.fn().mockImplementation(async () => {
            mode.levelPrepared = true;
            mode.gameState = {};
            mode.entryPhase = 'prepared';
            return true;
        });
        mode._waitForEntryRevealReadiness = vi.fn().mockResolvedValue(true);
        mode._showLevelIntro = vi.fn();
        mode._applyBoardAudioPolicy = vi.fn().mockResolvedValue();
        mode.showLevelStartCue = vi.fn().mockImplementation(async () => {
            order.push('countdown');
            mode.entryPhase = 'countdown';
            return true;
        });
        mode.beginLevelRun = vi.fn().mockImplementation(() => {
            mode.entryPhase = 'running';
            return true;
        });
        mode._beginGameplayReveal = vi.fn().mockImplementation(() => {
            order.push('begin-reveal');
            const revealState = {
                playablePromise: Promise.resolve(true),
                uiPromise: Promise.resolve(true),
            };
            mode.gameplayRevealState = revealState;
            return revealState;
        });

        mode.journeyEntryTransition = {
            play: vi.fn().mockImplementation(async ({ callbacks }) => {
                await callbacks.onBlackoutReached();
                order.push('blackout');

                await callbacks.onRevealStart();
                order.push('reveal');
                expect(mode.beginLevelRun).not.toHaveBeenCalled();
                expect(mode.entryPhase).toBe('revealing');

                await callbacks.onPlayable();
                order.push('playable');
                expect(mode.showLevelStartCue).toHaveBeenCalledTimes(1);
                expect(mode.beginLevelRun).toHaveBeenCalledTimes(1);
                expect(mode.entryPhase).toBe('running');

                return { success: true, aborted: false };
            }),
        };

        const entered = await mode.enterLevel(levelConfig.id);

        expect(entered).toBe(true);
        expect(order).toEqual(['blackout', 'begin-reveal', 'reveal', 'countdown', 'playable']);
        expect(mode._showLevelIntro).toHaveBeenCalledWith(levelConfig);
    });

    it.each([
        ['offscreen chapter orb', false, false, false],
        ['visible orb', true, false, true],
        ['visible orb with reduced motion', true, true, false],
        ['legacy anchor without visibility metadata', undefined, false, true],
    ])('preserves burst audio and gates the camera dive for %s', async (_label, onScreen, reducedMotion, moves) => {
        const { mode, finished, level } = createGuardedLaunchMode();
        const anchor = {
            ...(onScreen === false
                ? { x: 0.479, y: -0.1805, radius: 0.151 }
                : { x: 0.42, y: 0.38, radius: 0.12 }),
            onScreen,
            worldPosition: { x: -33.62, y: 297.28, z: -39.71 },
        };
        mode._resolveJourneyEntryAnchor.mockReturnValue(anchor);
        mode.deps.settingsManager = { get: () => ({ reducedMotion }) };
        mode._playJourneyTransitionCue = vi.fn();
        mode._startJourneyEntryMotion = vi.fn();
        const launching = mode.launchOdysseyLevel(level.id);
        const motionTimer = window.setTimeout.mock.calls.find(([, delay]) => delay === 120);
        expect(motionTimer).toBeDefined();
        motionTimer[0]();
        finished.resolve({ success: false });
        await expect(launching).resolves.toBe(false);
        expect(mode._playJourneyTransitionCue).toHaveBeenCalledWith('burst');
        expect(mode.journeyEntryTransition.play.mock.calls[0][0].anchor).toBe(anchor);
        if (moves) expect(mode._startJourneyEntryMotion).toHaveBeenCalledWith(level.id, anchor.worldPosition);
        else expect(mode._startJourneyEntryMotion).not.toHaveBeenCalled();
    });

    it.each(['surface', 'gameplay'])('rejects a cancelled chapter owner during %s preparation', async (phase) => {
        const {
            mode, driver, finished, level,
        } = createGuardedLaunchMode();
        const preparation = deferredEntryGate();
        const method = phase === 'surface' ? '_prepareGameplayReveal' : 'prepareLevelStart';
        mode[method].mockReturnValueOnce(preparation.promise);
        let current = true;
        const launching = mode.launchOdysseyLevel(level.id, { isCurrent: () => current });
        const preparing = driver.callbacks.onBlackoutReached();
        await Promise.resolve();
        await Promise.resolve();
        expect(mode[method]).toHaveBeenCalledTimes(1);
        current = false;
        preparation.resolve(true);
        await expect(preparing).resolves.toBe(false);
        await expect(driver.callbacks.onRevealStart()).resolves.toBe(false);
        mode.gameplayRevealState = { playablePromise: Promise.resolve(true) };
        await expect(driver.callbacks.onPlayable()).resolves.toBe(false);
        expect(mode._waitForEntryRevealReadiness).not.toHaveBeenCalled();
        expect(mode._beginGameplayReveal).not.toHaveBeenCalled();
        expect(mode.showLevelStartCue).not.toHaveBeenCalled();
        expect(mode.beginLevelRun).not.toHaveBeenCalled();
        finished.resolve({ success: false });
        await expect(launching).resolves.toBe(false);
    });

    it("covers a map click's theme compile with its own loading lease, uncovered by the reveal", async () => {
        const {
            mode, driver, finished, level,
        } = createGuardedLaunchMode();
        const uncover = vi.fn();
        const release = Object.assign(vi.fn(), { uncover });
        mode.deps.themeManager = {
            beginLoadingSurface: vi.fn(() => release),
            preloadAsyncRenderPipelines: vi.fn().mockResolvedValue(undefined),
        };
        const launching = mode.launchOdysseyLevel(level.id);
        // The journey flow brings its own lease; a click from the map has none to bring.
        await expect(driver.callbacks.onBlackoutReached()).resolves.toBe(true);
        // ...with a node-build budget: the tunnel animates over the theme's first frame (2026-10-19).
        expect(mode.deps.themeManager.beginLoadingSurface)
            .toHaveBeenCalledWith('cinematic-loading', { buildBudgetMs: 5, asyncComposite: true });
        await expect(driver.callbacks.onRevealStart()).resolves.toBe(true);
        expect(uncover).toHaveBeenCalledOnce();
        finished.resolve({ success: true });
        await expect(launching).resolves.toBe(true);
    });

    it('invalidates entry before onStop drains physics so a queued abort cannot restore the map', async () => {
        const {
            mode, driver, finished, level,
        } = createGuardedLaunchMode();
        const drain = deferredEntryGate();
        mode._drainLevelSession = vi.fn(() => drain.promise);
        const launching = mode.launchOdysseyLevel(level.id);
        const token = mode.themeRevealToken;
        const musicScope = {};
        mode._odysseyMusicScope = musicScope;
        mode.deps.soundManager.clearOdysseyMusicContext = vi.fn();
        const stopping = mode.onStop();
        expect(mode.themeRevealToken).toBeGreaterThan(token);
        expect(mode.deps.soundManager.clearOdysseyMusicContext).toHaveBeenCalledWith(musicScope, { restore: true });
        expect(mode._odysseyMusicScope).toBeNull();
        await driver.callbacks.onAbort({ reason: 'mode-stop' });
        await expect(driver.callbacks.onRevealStart()).resolves.toBe(false);
        expect(mode._restoreUIAfterTransitionAbort).not.toHaveBeenCalled();
        expect(mode._restoreBoardCameraAfterEntryAbort).not.toHaveBeenCalled();
        expect(mode.boardController.resumeRendering).not.toHaveBeenCalled();
        expect(mode._applyBoardAudioPolicy).not.toHaveBeenCalled();
        drain.resolve();
        await stopping;
        finished.resolve({ success: false });
        await launching;
    });

    it.each(['replacement', 'stop'])('preserves newer entry state after abort audio and %s', async (interruption) => {
        const {
            mode, driver, finished, level,
        } = createGuardedLaunchMode();
        const audio = deferredEntryGate();
        mode._applyBoardAudioPolicy.mockReturnValueOnce(audio.promise);
        const launching = mode.launchOdysseyLevel(level.id);
        const aborting = driver.callbacks.onAbort({ reason: 'blackout-callback-rejected' });
        expect(mode._applyBoardAudioPolicy).toHaveBeenCalledTimes(1);
        if (interruption === 'stop') await mode.onStop();
        else mode.themeRevealToken += 1;
        const newerConfig = { id: 12 };
        const newerState = {};
        Object.assign(mode, {
            currentLevelId: 12,
            currentLevelConfig: newerConfig,
            selectedLevelId: 12,
            gameState: newerState,
            isEnteringLevel: true,
        });
        audio.resolve();
        await aborting;
        finished.resolve({ success: false });
        await launching;
        expect(mode.currentLevelId).toBe(12);
        expect(mode.currentLevelConfig).toBe(newerConfig);
        expect(mode.selectedLevelId).toBe(12);
        expect(mode.gameState).toBe(newerState);
        expect(mode.isEnteringLevel).toBe(true);
    });

    it('does not clear a newer reveal or schedule parking after an old completion wait', async () => {
        const {
            mode, driver, finished, level,
        } = createGuardedLaunchMode();
        const ui = deferredEntryGate();
        const launching = mode.launchOdysseyLevel(level.id);
        mode.gameplayRevealState = { uiPromise: ui.promise };
        const completing = driver.callbacks.onComplete();
        mode.themeRevealToken += 1;
        const newerReveal = {};
        mode.gameplayRevealState = newerReveal;
        ui.resolve();
        await completing;
        expect(mode.gameplayRevealState).toBe(newerReveal);
        expect(mode._restoreTransitionMusicDuck).not.toHaveBeenCalled();
        expect(mode._cancelBoardParkTimer).not.toHaveBeenCalled();
        finished.resolve({ success: false });
        await launching;
    });

    it('does not begin a replacement session after an old ready cue resolves true', async () => {
        const {
            mode, driver, finished, level,
        } = createGuardedLaunchMode();
        const cue = deferredEntryGate();
        mode.showLevelStartCue.mockReturnValueOnce(cue.promise);
        const launching = mode.launchOdysseyLevel(level.id);
        mode.gameplayRevealState = { playablePromise: Promise.resolve(true) };
        const playing = driver.callbacks.onPlayable();
        await settleEntryTasks();
        expect(mode.showLevelStartCue).toHaveBeenCalledTimes(1);
        mode.themeRevealToken += 1;
        cue.resolve(true);
        await expect(playing).resolves.toBe(false);
        expect(mode.beginLevelRun).not.toHaveBeenCalled();
        finished.resolve({ success: false });
        await launching;
    });

    it.each(['preparation', 'ready'])('requires Resume and a full cue after map entry loses focus during %s', async (stage) => {
        const { mode, driver, finished, level } = createGuardedLaunchMode();
        mode.beginLevelRun.mockReturnValue(true);
        const cue = deferredEntryGate();
        if (stage === 'ready') mode.showLevelStartCue.mockReturnValueOnce(cue.promise);
        const launching = mode.launchOdysseyLevel(level.id);
        if (stage === 'preparation') window.dispatchEvent({ type: 'blur' });
        mode.gameplayRevealState = { playablePromise: Promise.resolve(true) };
        const playing = driver.callbacks.onPlayable();
        await settleEntryTasks();
        if (stage === 'ready') {
            expect(mode.showLevelStartCue).toHaveBeenCalledOnce();
            document.hidden = true;
            document.dispatchEvent({ type: 'visibilitychange' });
            cue.resolve(true);
        }
        document.hidden = false;
        window.dispatchEvent({ type: 'focus' });
        await settleEntryTasks();
        expect(mode.beginLevelRun).not.toHaveBeenCalled();
        const modal = document.getElementById('odyssey-flow-overlay');
        expect(modal.dataset.visibilityHeld).toBe('true');
        modal.querySelector('[data-flow-action="resume"]').click();
        await expect(playing).resolves.toBe(true);
        expect(mode.showLevelStartCue).toHaveBeenCalledTimes(stage === 'ready' ? 2 : 1);
        expect(mode.beginLevelRun).toHaveBeenCalledOnce();
        expect(document.getElementById('odyssey-flow-overlay')).toBeNull();
        finished.resolve({ success: true });
        await launching;
    });

    it('settles a suspended ordinary entry on stop without starting the board', async () => {
        const { mode, driver, finished, level } = createGuardedLaunchMode();
        const launching = mode.launchOdysseyLevel(level.id);
        window.dispatchEvent({ type: 'blur' });
        mode.gameplayRevealState = { playablePromise: Promise.resolve(true) };
        const playing = driver.callbacks.onPlayable();
        await settleEntryTasks();
        const stopping = mode.onStop();
        expect(document.getElementById('odyssey-flow-overlay')).toBeNull();
        await expect(playing).resolves.toBe(false);
        await stopping;
        expect(mode.beginLevelRun).not.toHaveBeenCalled();
        finished.resolve({ success: false });
        await launching;
    });

    it('routes Map from a suspended ordinary entry through the launcher abort recovery', async () => {
        const { mode, driver, finished, level } = createGuardedLaunchMode();
        const launching = mode.launchOdysseyLevel(level.id);
        window.dispatchEvent({ type: 'blur' });
        mode.gameplayRevealState = { playablePromise: Promise.resolve(true) };
        const playing = driver.callbacks.onPlayable();
        await settleEntryTasks();
        const modal = document.getElementById('odyssey-flow-overlay');
        modal.querySelector('[data-flow-action="map"]').click();
        await expect(playing).resolves.toBe(false);
        expect(mode.journeyEntryTransition.abort).toHaveBeenCalledWith('map-requested');
        expect(modal.dataset.retained).toBe('true');
        await driver.callbacks.onAbort({ reason: 'map-requested' });
        expect(mode._restoreUIAfterTransitionAbort).toHaveBeenCalledWith(level.id);
        expect(mode.beginLevelRun).not.toHaveBeenCalled();
        finished.resolve({ success: false });
        await launching;
        expect(document.getElementById('odyssey-flow-overlay')).toBeNull();
    });

    it('showLevelStartCue keeps the first frame frozen until GO and adapts for fast levels', async () => {
        vi.useFakeTimers();

        const { mode } = createMode();
        const levelConfig = createLevelConfig(20, { name: 'Solar Eclipse' });
        mode.currentLevelConfig = levelConfig;
        mode.gameState = {
            dropInterval: 450,
        };

        const cuePromise = mode.showLevelStartCue(levelConfig, mode.gameState);

        expect(mode.entryPhase).toBe('countdown');
        expect(document.getElementById('odyssey-level-start-cue')).toBeTruthy();
        expect(document.getElementById('odyssey-level-start-cue-label')?.textContent).toBe('READY');

        await vi.advanceTimersByTimeAsync(799);
        expect(document.getElementById('odyssey-level-start-cue-label')?.textContent).toBe('READY');

        await vi.advanceTimersByTimeAsync(1);
        expect(document.getElementById('odyssey-level-start-cue-label')?.textContent).toBe('GO');

        await vi.advanceTimersByTimeAsync(279);
        expect(document.getElementById('odyssey-level-start-cue')).toBeTruthy();

        await vi.advanceTimersByTimeAsync(1);
        await expect(cuePromise).resolves.toBe(true);
        expect(document.getElementById('odyssey-level-start-cue')).toBeNull();

        vi.useRealTimers();
    });

    it('runs journey loading hooks under the launcher and keeps original music and intro ownership', async () => {
        const { mode, driver, finished, level } = createGuardedLaunchMode();
        const loading = deferredEntryGate();
        const reveal = deferredEntryGate();
        const onBlackoutReached = vi.fn(() => loading.promise);
        const onRevealStart = vi.fn(() => reveal.promise);
        const beginPreparedRun = vi.fn().mockResolvedValue(true);
        const launching = mode.launchOdysseyLevel(level.id, {
            source: 'journey-flow', onBlackoutReached, onRevealStart, beginPreparedRun,
        });
        const preparing = driver.callbacks.onBlackoutReached();
        expect(onBlackoutReached).toHaveBeenCalledOnce();
        expect(mode._prepareGameplayReveal).not.toHaveBeenCalled();
        loading.resolve(true);
        await expect(preparing).resolves.toBe(true);
        expect(mode._prepareGameplayReveal).toHaveBeenCalledOnce();
        const revealing = driver.callbacks.onRevealStart();
        expect(onRevealStart).toHaveBeenCalledOnce();
        expect(mode._beginGameplayReveal).not.toHaveBeenCalled();
        reveal.resolve(true);
        await expect(revealing).resolves.toBe(true);
        expect(mode._beginGameplayReveal).toHaveBeenCalledOnce();
        expect(mode._showLevelIntro).not.toHaveBeenCalled();
        expect(mode._captureBoardTrack).not.toHaveBeenCalled();
        mode.gameplayRevealState = { playablePromise: Promise.resolve(true) };
        await expect(driver.callbacks.onPlayable()).resolves.toBe(true);
        expect(beginPreparedRun).toHaveBeenCalledOnce();
        expect(mode.showLevelStartCue).not.toHaveBeenCalled();
        finished.resolve({ success: true });
        await launching;
    });

    it('cancels the board boot before awaiting preparation on a return to the map', async () => {
        const { mode, driver, finished, level } = createGuardedLaunchMode();
        const board = deferredEntryGate();
        mode.prepareLevelStart.mockImplementation(({ signal } = {}) => {
            signal?.addEventListener('abort', () => board.resolve(false), { once: true });
            return board.promise;
        });
        const launching = mode.launchOdysseyLevel(level.id, { source: 'journey-flow', beginPreparedRun: vi.fn() });
        const preparing = driver.callbacks.onBlackoutReached();
        await settleEntryTasks();
        expect(mode.prepareLevelStart).toHaveBeenCalledOnce();
        const aborting = driver.callbacks.onAbort({ reason: 'map-requested' });
        await settleEntryTasks();
        expect(mode._cleanupPreparedLevelStart).toHaveBeenCalledOnce();
        await expect(preparing).resolves.toBe(false);
        await aborting;
        finished.resolve({ success: false });
        await launching;
    });

    it('does not restore the map over pending theme work when journey preparation aborts', async () => {
        const { mode, driver, finished, level } = createGuardedLaunchMode();
        mode._journeyFlowOperation = {};
        mode._scenicJourneyOperation = mode._journeyFlowOperation;
        const theme = deferredEntryGate();
        mode._activateLevelThemeVisuals.mockReturnValueOnce(theme.promise);
        mode.prepareLevelStart.mockRejectedValueOnce(new Error('fixture preparation rejected'));
        const launching = mode.launchOdysseyLevel(level.id, { source: 'journey-flow', beginPreparedRun: vi.fn() });
        const preparing = driver.callbacks.onBlackoutReached();
        await settleEntryTasks();
        expect(mode._activateLevelThemeVisuals).toHaveBeenCalledOnce();
        const aborting = driver.callbacks.onAbort({ reason: 'map-requested' });
        await settleEntryTasks();
        expect(mode._restoreUIAfterTransitionAbort).not.toHaveBeenCalled();
        expect(mode._cleanupPreparedLevelStart).not.toHaveBeenCalled();
        theme.resolve(true);
        await expect(preparing).resolves.toBe(false);
        await aborting;
        expect(mode._scenicJourneyOperation).toBeNull();
        expect(mode._cleanupPreparedLevelStart).toHaveBeenCalledOnce();
        expect(mode._restoreUIAfterTransitionAbort).toHaveBeenCalledOnce();
        finished.resolve({ success: false });
        await launching;
    });

    it('rejects a cancelled loading hook before beginning board or theme preparation', async () => {
        const { mode, driver, finished, level } = createGuardedLaunchMode();
        const launching = mode.launchOdysseyLevel(level.id, {
            source: 'journey-flow', beginPreparedRun: vi.fn(), onBlackoutReached: async () => false,
        });
        await expect(driver.callbacks.onBlackoutReached()).resolves.toBe(false);
        expect(mode.prepareLevelStart).not.toHaveBeenCalled();
        expect(mode._activateLevelThemeVisuals).not.toHaveBeenCalled();
        finished.resolve({ success: false });
        await launching;
    });

    it('onStop clears an active level start cue before GO', async () => {
        vi.useFakeTimers();

        const { mode } = createMode();
        const levelConfig = createLevelConfig();
        mode.currentLevelConfig = levelConfig;
        mode.gameState = {
            animationId: null,
            dropInterval: 450,
        };

        const cuePromise = mode.showLevelStartCue(levelConfig, mode.gameState);

        expect(document.getElementById('odyssey-level-start-cue')).toBeTruthy();

        await mode.onStop();

        await expect(cuePromise).resolves.toBe(false);
        expect(document.getElementById('odyssey-level-start-cue')).toBeNull();
        expect(mode.entryPhase).toBe('idle');

        vi.useRealTimers();
    });

    it('reveals immediately when gameplay and theme critical readiness are both ready', async () => {
        const { mode } = createMode();
        const levelConfig = createLevelConfig();
        mode.themeRevealToken = 3;
        mode.transitionManager = {
            waitForThemeCriticalReady: vi.fn().mockResolvedValue(true),
        };
        mode._confirmFirstGameplayComposite = vi.fn().mockResolvedValue(true);
        mode._scheduleThemeFullReadySettlement = vi.fn();

        const ready = await mode._waitForEntryRevealReadiness(levelConfig, 3);

        expect(ready).toBe(true);
        expect(mode.transitionManager.waitForThemeCriticalReady).toHaveBeenCalledTimes(1);
        expect(mode.transitionManager.waitForThemeCriticalReady).toHaveBeenCalledWith(levelConfig, 900, { settleFade: true });
        expect(mode._confirmFirstGameplayComposite).toHaveBeenCalledWith(2600);
        expect(mode._scheduleThemeFullReadySettlement).toHaveBeenCalledWith(levelConfig, 3, {
            safePresentation: false,
        });
    });

    it('falls back to a neutral backdrop when critical readiness misses the reveal window', async () => {
        const { mode } = createMode();
        const levelConfig = createLevelConfig();
        mode.themeRevealToken = 7;
        mode.transitionManager = {
            waitForThemeCriticalReady: vi.fn()
                .mockResolvedValueOnce(false)
                .mockResolvedValueOnce(false),
        };
        mode._confirmFirstGameplayComposite = vi.fn().mockResolvedValue(true);
        mode._showNeutralThemeFallbackBackdrop = vi.fn();
        mode._scheduleThemeFullReadySettlement = vi.fn();

        const ready = await mode._waitForEntryRevealReadiness(levelConfig, 7);

        expect(ready).toBe(true);
        expect(mode.transitionManager.waitForThemeCriticalReady).toHaveBeenNthCalledWith(1, levelConfig, 900, { settleFade: true });
        expect(mode.transitionManager.waitForThemeCriticalReady).toHaveBeenNthCalledWith(2, levelConfig, 1400, { settleFade: true });
        expect(mode._showNeutralThemeFallbackBackdrop).toHaveBeenCalledTimes(1);
        expect(mode._scheduleThemeFullReadySettlement).toHaveBeenCalledWith(levelConfig, 7, {
            safePresentation: true,
        });
    });

    it('rejects stale reveal readiness when the entry token has been superseded', async () => {
        const { mode } = createMode();
        const levelConfig = createLevelConfig();
        mode.themeRevealToken = 11;
        mode.transitionManager = {
            waitForThemeCriticalReady: vi.fn().mockResolvedValue(true),
        };
        mode._confirmFirstGameplayComposite = vi.fn().mockImplementation(async () => {
            mode.themeRevealToken = 12;
            return true;
        });
        mode._scheduleThemeFullReadySettlement = vi.fn();

        const ready = await mode._waitForEntryRevealReadiness(levelConfig, 11);

        expect(ready).toBe(false);
        expect(mode._scheduleThemeFullReadySettlement).not.toHaveBeenCalled();
    });

    it('retries a slow first gameplay composite before aborting the entry', async () => {
        const { mode } = createMode();
        const levelConfig = createLevelConfig();
        mode.themeRevealToken = 21;
        mode.transitionManager = {
            waitForThemeCriticalReady: vi.fn().mockResolvedValue(true),
        };
        mode._confirmFirstGameplayComposite = vi.fn()
            .mockResolvedValueOnce(false)
            .mockResolvedValueOnce(true);
        mode._showNeutralThemeFallbackBackdrop = vi.fn();
        mode._scheduleThemeFullReadySettlement = vi.fn();

        const ready = await mode._waitForEntryRevealReadiness(levelConfig, 21);

        expect(ready).toBe(true);
        expect(mode._confirmFirstGameplayComposite).toHaveBeenNthCalledWith(1, 2600);
        expect(mode._confirmFirstGameplayComposite).toHaveBeenNthCalledWith(2, 2200);
        expect(mode._showNeutralThemeFallbackBackdrop).not.toHaveBeenCalled();
        expect(mode._scheduleThemeFullReadySettlement).toHaveBeenCalledWith(levelConfig, 21, {
            safePresentation: false,
        });
    });

    it('falls back to a guarded reveal when the first gameplay composite stays slow', async () => {
        const { mode } = createMode();
        const levelConfig = createLevelConfig();
        mode.themeRevealToken = 22;
        mode.transitionManager = {
            waitForThemeCriticalReady: vi.fn().mockResolvedValue(true),
        };
        mode._confirmFirstGameplayComposite = vi.fn()
            .mockResolvedValueOnce(false)
            .mockResolvedValueOnce(false);
        mode._showNeutralThemeFallbackBackdrop = vi.fn();
        mode._scheduleThemeFullReadySettlement = vi.fn();

        const ready = await mode._waitForEntryRevealReadiness(levelConfig, 22);

        expect(ready).toBe(true);
        expect(mode._confirmFirstGameplayComposite).toHaveBeenNthCalledWith(1, 2600);
        expect(mode._confirmFirstGameplayComposite).toHaveBeenNthCalledWith(2, 2200);
        expect(mode._showNeutralThemeFallbackBackdrop).toHaveBeenCalledTimes(1);
        expect(mode._scheduleThemeFullReadySettlement).toHaveBeenCalledWith(levelConfig, 22, {
            safePresentation: true,
        });
    });

    it('gives heavy Odyssey entries a longer blackout hold budget', () => {
        const { mode } = createMode();
        const timings = mode._buildJourneyEntryTimings(createLevelConfig(24, {
            theme: {
                primary: 'crystal-cave',
                transitionIn: 'crossfade',
            },
            mechanics: {
                baseMode: 'infinity',
                board: {
                    columns: 10,
                    rows: 24,
                    startingRows: 4,
                },
            },
        }));

        expect(timings.maxBlackoutHoldMs).toBeGreaterThan(5200);
        expect(timings.maxBlackoutHoldMs).toBe(8900);
    });

    it('board play button captures the selected level immediately for launch', () => {
        const { mode } = createMode();
        mode.selectedLevelId = 7;
        mode.launchOdysseyLevel = vi.fn();

        mode._createBoardInfoOverlay();

        const playBtn = document.getElementById('level-panel-play-btn');
        playBtn.click();
        mode.selectedLevelId = 9;

        expect(mode.launchOdysseyLevel).toHaveBeenCalledTimes(1);
        expect(mode.launchOdysseyLevel).toHaveBeenCalledWith(7, { source: 'board-panel' });
    });

    it('restores the 3D board surface on entry abort without reopening the legacy selector', async () => {
        window.settings = { effectQuality: 'High' };
        window.setTimeout = vi.fn(() => 1);
        window.clearTimeout = vi.fn();

        const { mode } = createMode();
        const levelConfig = createLevelConfig(20, { id: 4 });

        mode.odysseyState.isLevelUnlocked = vi.fn(() => true);
        mode.levelRegistry.resolveLevelPresentation = vi.fn(() => levelConfig);
        mode._captureBoardTrack = vi.fn();
        mode._resetLevelMetrics = vi.fn();
        mode._resolveJourneyEntryAnchor = vi.fn(() => ({ x: 0.5, y: 0.5, worldPosition: null }));
        mode._buildJourneyEntryPalette = vi.fn(() => ({}));
        mode._prefetchLevelAssets = vi.fn().mockResolvedValue(true);
        mode._setTransitionMusicDuck = vi.fn();
        mode._restoreTransitionMusicDuck = vi.fn();
        mode._prepareGameplayReveal = vi.fn().mockResolvedValue(true);
        mode._activateLevelThemeVisuals = vi.fn().mockResolvedValue(false);
        mode.prepareLevelStart = vi.fn().mockResolvedValue(true);
        mode._applyBoardAudioPolicy = vi.fn().mockResolvedValue();
        mode._showLevelSelectUI = vi.fn();
        mode._updateLevelPreview = vi.fn();
        mode.boardController = {
            teardownInteraction: vi.fn(),
            setupInteraction: vi.fn(),
            pauseRendering: vi.fn(),
            resumeRendering: vi.fn(),
            travelToLevel: vi.fn().mockResolvedValue(true),
        };

        mode.journeyEntryTransition = {
            play: vi.fn().mockImplementation(async ({ callbacks }) => {
                const ready = await callbacks.onBlackoutReached();
                if (ready === false) {
                    await callbacks.onAbort({ reason: 'blackout-callback-rejected' });
                    return { success: false, aborted: true, reason: 'blackout-callback-rejected' };
                }
                return { success: true, aborted: false };
            }),
        };

        const entered = await mode.launchOdysseyLevel(levelConfig.id, { source: 'board-panel' });
        await Promise.resolve();
        await Promise.resolve();

        expect(entered).toBe(false);
        expect(mode._showLevelSelectUI).not.toHaveBeenCalled();
        expect(mode.boardController.resumeRendering).toHaveBeenCalledTimes(1);
        expect(mode.boardController.setupInteraction).toHaveBeenCalledTimes(1);
        expect(mode._updateLevelPreview).toHaveBeenCalledWith(levelConfig.id);
        expect(mode.selectedLevelId).toBe(levelConfig.id);
    });

    it.each([
        { phase: 'entry', isEnteringLevel: true, isInBoardView: true },
        { phase: 'gameplay', isEnteringLevel: false, isInBoardView: false },
    ])('keeps the map header hidden when closing the navigator during $phase', (state) => {
        const { mode } = createMode();
        const overlay = document.createElement('div');
        overlay.id = 'odyssey-board-overlay';
        document.body.appendChild(overlay);
        mode.isEnteringLevel = state.isEnteringLevel;
        mode.isInBoardView = state.isInBoardView;

        // Gameplay reveal closes the navigator before the delayed map parking runs.
        mode.closeOdysseyNavigator({ restoreBoardPreview: false });

        expect(overlay.style.visibility).toBe('hidden');
        expect(overlay.style.opacity).toBe('0');
        expect(overlay.style.pointerEvents).toBe('none');
    });

    it('restores the map header when closing the navigator after returning to the board', () => {
        const { mode } = createMode();
        const overlay = document.createElement('div');
        overlay.id = 'odyssey-board-overlay';
        document.body.appendChild(overlay);
        mode.isEnteringLevel = false;
        mode.isInBoardView = true;
        mode._setBoardOverlaySuppressed(true);

        mode.closeOdysseyNavigator({ restoreBoardPreview: false });

        expect(overlay.style.visibility).toBe('');
        expect(overlay.style.opacity).toBe('');
        expect(overlay.style.pointerEvents).toBe('');
    });

    it.each(['scenic', 'chapter'])('keeps %s world restoration free of map UI until Map is chosen', async (kind) => {
        const { mode } = createMode();
        const journey = {};
        mode._journeyFlowOperation = journey;
        mode._scenicJourneyOperation = kind === 'scenic' ? journey : null;
        mode._chapterFlowActive = kind === 'chapter';
        mode.isInBoardView = true;
        mode.isEnteringLevel = false;
        const overlay = document.createElement('div');
        overlay.id = 'odyssey-board-overlay';
        const panel = document.createElement('div');
        panel.id = 'odyssey-level-panel';
        overlay.appendChild(panel);
        document.body.appendChild(overlay);
        const boardContainer = document.createElement('div');
        boardContainer.id = 'odyssey-board-3d';
        document.body.appendChild(boardContainer);
        mode.boardController = {
            setupInteraction: vi.fn(), teardownInteraction: vi.fn(),
            travelToLevel: vi.fn().mockResolvedValue(true), focusOnLevel: vi.fn(),
        };
        mode.boardTrackKey = 'original-map-track';
        mode.deps.soundManager.musicTrack = 'playing-level-track';
        mode._createBoardInfoOverlay = vi.fn();
        mode._resolveWarpPreinitMode = vi.fn(() => 'off');
        mode._scheduleDeferredWarpPreinit = vi.fn();

        // Exercise the entire restoration under the return portal, before the
        // outer chapter caller has a chance to suppress its overlay afterwards.
        await mode._showBoardView({ showLoadingOverlay: false, keepBoardLocked: true, focusLevelId: 5 });
        mode.closeOdysseyNavigator({ restoreBoardPreview: false });
        mode._restoreBoardOverlayAfterLaunchAttempt();
        mode._updateLevelPreview(3);
        mode.setOdysseyNavigatorButtonVisible(true);
        mode._unlockOdysseyBoardAfterLaunchAttempt();

        expect(overlay.style.visibility).toBe('hidden');
        expect(boardContainer.style.pointerEvents).toBe('none');
        expect(panel.classList.contains('hidden')).toBe(true);
        expect(mode.odysseyNavigatorButton.classList.contains('visible')).toBe(false);
        expect(mode.boardController.setupInteraction).not.toHaveBeenCalled();
        expect(mode.boardTrackKey).toBe(kind === 'scenic' ? 'original-map-track' : 'playing-level-track');
        if (kind === 'chapter') {
            expect(mode.boardController.focusOnLevel).toHaveBeenCalledWith(5);
            expect(mode.boardController.travelToLevel).not.toHaveBeenCalled();
        }

        if (kind === 'chapter') mode._chapterFlowActive = false;
        else mode._journeyFlowOperation = null;
        mode._restoreBoardOverlayAfterLaunchAttempt();
        mode.setOdysseyNavigatorButtonVisible(true);
        mode._unlockOdysseyBoardAfterLaunchAttempt();
        expect(overlay.style.visibility).toBe('');
        expect(boardContainer.style.pointerEvents).toBe('');
        expect(mode.odysseyNavigatorButton.classList.contains('visible')).toBe(true);
        expect(mode.boardController.setupInteraction).toHaveBeenCalledOnce();
    });

    it('navigator launches focus the board before starting the shared launcher', async () => {
        // The navigator's own press handling is odyssey-navigator-model.test.js; this is the
        // mode's half: travel to the orb, close the open navigator, then the shared launcher.
        const { mode } = createMode();
        const levelConfig = createLevelConfig(20, { id: 6, chapterLevel: 1 });
        const order = [];

        mode.isInBoardView = true;
        mode.boardController = {
            travelToLevel: vi.fn().mockImplementation(async () => {
                order.push('travel');
                return true;
            }),
        };
        mode.launchOdysseyLevel = vi.fn().mockImplementation(async () => {
            order.push('launch');
            return true;
        });
        const navigator = document.createElement('div');
        navigator.id = 'odyssey-level-select';
        navigator.style.display = 'flex';
        document.body.appendChild(navigator);
        expect(mode._isOdysseyNavigatorOpen()).toBe(true);

        await mode._launchLevelFromNavigator(levelConfig.id);

        expect(order).toEqual(['travel', 'launch']);
        expect(mode.boardController.travelToLevel).toHaveBeenCalledWith(levelConfig.id);
        expect(mode.launchOdysseyLevel).toHaveBeenCalledWith(levelConfig.id, { source: 'selector' });
        expect(mode._isOdysseyNavigatorOpen()).toBe(false);
    });

    it('does not enter from the navigator when the glide to the orb was interrupted', async () => {
        // Audit 2026-10-23: Play entered the orb even when a scroll had stopped its glide, so the
        // portal centred on an orb no longer in front of the player.
        const { mode } = createMode();
        const levelConfig = createLevelConfig(20, { id: 6, chapterLevel: 1 });
        mode.isInBoardView = true;
        mode.boardController = { travelToLevel: vi.fn().mockResolvedValue(false) };
        mode.launchOdysseyLevel = vi.fn().mockResolvedValue(true);
        mode.closeOdysseyNavigator = vi.fn();
        await expect(mode._launchLevelFromNavigator(levelConfig.id)).resolves.toBe(false);
        expect(mode.launchOdysseyLevel).not.toHaveBeenCalled();
        expect(mode.closeOdysseyNavigator).not.toHaveBeenCalled();
    });

    it('returnToBoard waits for board rebuild before restoring inputs', async () => {
        const { mode } = createMode();
        const order = [];
        let releaseBoardReady = null;

        mode.currentLevelId = 9;
        mode.currentLevelConfig = createLevelConfig(20, { id: 9 });
        mode._buildJourneyEntryPalette = vi.fn(() => ({
            primary: '#112233',
            accent: '#223344',
            highlight: '#ddeeff',
            shadow: '#05070d',
        }));
        mode._buildJourneyReturnTimings = vi.fn(() => ({ maxBlackoutHoldMs: 1600 }));
        mode._resolveJourneyReturnDepartureAnchor = vi.fn(() => ({
            x: 0.42,
            y: 0.58,
            radius: 0.16,
            onScreen: true,
        }));
        mode._resolveJourneyReturnArrivalAnchor = vi.fn(() => ({
            x: 0.74,
            y: 0.24,
            radius: 0.14,
            onScreen: true,
        }));
        mode.onStop = vi.fn().mockResolvedValue();
        mode._applyBoardAudioPolicy = vi.fn().mockResolvedValue();
        mode._showBoardView = vi.fn().mockImplementation(async () => {
            order.push('show-board');
            await new Promise((resolve) => {
                releaseBoardReady = resolve;
            });
            order.push('board-ready');
            return true;
        });
        mode._unlockOdysseyBoardAfterLaunchAttempt = vi.fn(() => {
            order.push('unlock');
        });
        mode.setOdysseyNavigatorButtonVisible = vi.fn((visible) => {
            order.push(`nav-${visible}`);
        });
        mode._restoreInputs = vi.fn(() => {
            order.push('restore-inputs');
        });
        mode.journeyReturnTransition = {
            play: vi.fn().mockImplementation(async ({ callbacks }) => {
                order.push('play');
                const blackoutResult = await callbacks.onBlackoutReached();
                order.push(`arrival-${blackoutResult.arrivalAnchor.x}`);
                await callbacks.onRevealStart();
                order.push('reveal');
                await callbacks.onComplete();
                order.push('complete');
                return { success: true, aborted: false };
            }),
        };

        const returnPromise = mode.returnToBoard();
        await Promise.resolve();
        await Promise.resolve();

        expect(order).toEqual(['play', 'show-board']);
        expect(mode._restoreInputs).not.toHaveBeenCalled();

        releaseBoardReady();
        await returnPromise;

        expect(order).toEqual([
            'play',
            'show-board',
            'board-ready',
            // The map's button comes back under the shut gate (the header makes room for it
            // before the first open frame); the map itself is unlocked as the gate opens.
            'nav-true',
            'arrival-0.74',
            'unlock',
            'nav-true',
            'reveal',
            'restore-inputs',
            'complete',
        ]);
        expect(mode._showBoardView).toHaveBeenCalledWith({
            showLoadingOverlay: false,
            minOverlayDisplayMs: 0,
            focusLevelId: 9,
            keepBoardLocked: true,
        });
    });

    it('returnToBoard rebuilds the board focused on the completed level', async () => {
        const { mode } = createMode();

        mode.currentLevelId = 12;
        mode.currentLevelConfig = createLevelConfig(20, { id: 12 });
        mode._buildJourneyEntryPalette = vi.fn(() => ({
            primary: '#112233',
            accent: '#223344',
            highlight: '#ddeeff',
            shadow: '#05070d',
        }));
        mode._buildJourneyReturnTimings = vi.fn(() => ({ maxBlackoutHoldMs: 1600 }));
        mode._resolveJourneyReturnDepartureAnchor = vi.fn(() => ({
            x: 0.4,
            y: 0.6,
            radius: 0.16,
            onScreen: true,
        }));
        mode._resolveJourneyReturnArrivalAnchor = vi.fn(() => ({
            x: 0.61,
            y: 0.31,
            radius: 0.12,
            onScreen: true,
        }));
        mode.onStop = vi.fn().mockResolvedValue();
        mode._applyBoardAudioPolicy = vi.fn().mockResolvedValue();
        mode._showBoardView = vi.fn().mockResolvedValue(true);
        mode._unlockOdysseyBoardAfterLaunchAttempt = vi.fn();
        mode.setOdysseyNavigatorButtonVisible = vi.fn();
        mode._restoreInputs = vi.fn();
        mode.journeyReturnTransition = {
            play: vi.fn().mockImplementation(async ({ callbacks }) => {
                const blackoutResult = await callbacks.onBlackoutReached();
                expect(blackoutResult).toEqual({
                    arrivalAnchor: {
                        x: 0.61,
                        y: 0.31,
                        radius: 0.12,
                        onScreen: true,
                    },
                });
                await callbacks.onRevealStart();
                await callbacks.onComplete();
                return { success: true, aborted: false };
            }),
        };

        await expect(mode.returnToBoard()).resolves.toBe(true);

        expect(mode._showBoardView).toHaveBeenCalledWith({
            showLoadingOverlay: false,
            minOverlayDisplayMs: 0,
            focusLevelId: 12,
            keepBoardLocked: true,
        });
        expect(mode._resolveJourneyReturnArrivalAnchor).toHaveBeenCalledWith(12);
    });

    it('returnToBoard builds a new board under the gate when the settings changed during the orb', async () => {
        // A new tier or antialiasing (needsQualityRebuild) shows only on a new build: the parked
        // board is disposed before the map is shown, and the new one is built framed on the orb.
        const { mode } = createMode();
        const order = [];
        mode.currentLevelId = 12;
        mode.currentLevelConfig = createLevelConfig(20, { id: 12 });
        mode._buildJourneyEntryPalette = vi.fn(() => ({
            primary: '#112233', accent: '#223344', highlight: '#ddeeff', shadow: '#05070d',
        }));
        mode._buildJourneyReturnTimings = vi.fn(() => ({ maxBlackoutHoldMs: 1600 }));
        mode._resolveJourneyReturnDepartureAnchor = vi.fn(() => ({
            x: 0.4, y: 0.6, radius: 0.16, onScreen: true,
        }));
        mode._resolveJourneyReturnArrivalAnchor = vi.fn(() => ({
            x: 0.61, y: 0.31, radius: 0.12, onScreen: true,
        }));
        mode.onStop = vi.fn().mockResolvedValue();
        mode._applyBoardAudioPolicy = vi.fn().mockResolvedValue();
        mode.boardController = { needsQualityRebuild: () => 'tier' };
        mode._disposeOdysseyBoard = vi.fn(() => { order.push('dispose'); mode.boardController = null; });
        mode._showBoardView = vi.fn(async () => { order.push('show'); return true; });
        mode._unlockOdysseyBoardAfterLaunchAttempt = vi.fn();
        mode.setOdysseyNavigatorButtonVisible = vi.fn();
        mode._restoreInputs = vi.fn();
        mode.journeyReturnTransition = {
            play: vi.fn().mockImplementation(async ({ callbacks }) => {
                await callbacks.onBlackoutReached();
                await callbacks.onRevealStart();
                await callbacks.onComplete();
                return { success: true, aborted: false };
            }),
        };

        await expect(mode.returnToBoard()).resolves.toBe(true);

        expect(order).toEqual(['dispose', 'show']);
        expect(mode._showBoardView).toHaveBeenCalledWith({
            showLoadingOverlay: false,
            minOverlayDisplayMs: 0,
            focusLevelId: 12,
            keepBoardLocked: true,
            seatOnFocus: true,
        });
    });

    it('returnToBoard abort fallback never re-shows the raw gameplay shell', async () => {
        const { mode } = createMode();
        const {
            bgContainer,
            gameContainer,
            phaserContainer,
            statsBar,
        } = appendGameplayShell();

        mode.currentLevelId = 5;
        mode.currentLevelConfig = createLevelConfig(20, { id: 5 });
        mode._buildJourneyEntryPalette = vi.fn(() => ({
            primary: '#112233',
            accent: '#223344',
            highlight: '#ddeeff',
            shadow: '#05070d',
        }));
        mode._buildJourneyReturnTimings = vi.fn(() => ({ maxBlackoutHoldMs: 1600 }));
        mode._resolveJourneyReturnDepartureAnchor = vi.fn(() => ({
            x: 0.4,
            y: 0.6,
            radius: 0.16,
            onScreen: true,
        }));
        mode.onStop = vi.fn().mockResolvedValue();
        mode._applyBoardAudioPolicy = vi.fn().mockResolvedValue();
        mode._showBoardView = vi.fn().mockResolvedValue(true);
        mode._restoreInputs = vi.fn();
        mode.journeyReturnTransition = {
            play: vi.fn().mockImplementation(async ({ callbacks }) => {
                await callbacks.onAbort({ reason: 'blackout-callback-rejected' });
                return { success: false, aborted: true, reason: 'blackout-callback-rejected' };
            }),
        };

        await expect(mode.returnToBoard()).resolves.toBe(false);

        expect(gameContainer.style.visibility).toBe('hidden');
        expect(gameContainer.style.opacity).toBe('0');
        expect(phaserContainer.style.visibility).toBe('hidden');
        expect(phaserContainer.style.opacity).toBe('0');
        expect(statsBar.style.visibility).toBe('hidden');
        expect(statsBar.style.opacity).toBe('0');
        expect(bgContainer.style.opacity).toBe('0');
        expect(mode._showBoardView).toHaveBeenCalledWith({
            showLoadingOverlay: false,
            minOverlayDisplayMs: 0,
            focusLevelId: 5,
            keepBoardLocked: false,
        });
    });

    it('initializes the board from resolved level presentations and registry layout', async () => {
        window.settings = { effectQuality: 'High' };

        const { mode } = createMode();
        const initializeSpy = vi.spyOn(OdysseyBoardController.prototype, 'initialize')
            .mockResolvedValue();
        const completionSpy = vi.spyOn(mode.odysseyState, 'getLevelCompletion')
            .mockImplementation((levelId) => (levelId === 1 ? { stars: 2 } : null));
        mode.odysseyState.unlockedLevels = new Set([1, 2, 3]);
        mode.transitionManager = {
            preInitWarp: vi.fn(),
        };

        await mode._initializeOdysseyBoard();

        expect(initializeSpy).toHaveBeenCalledTimes(1);
        const [levelData, progressData, presentationLayout] = initializeSpy.mock.calls[0];
        expect(completionSpy).toHaveBeenCalledTimes(mode.levelRegistry.getTotalLevels());
        expect(levelData[0]).toMatchObject({
            id: 1,
            pathPosition: 0,
            iconThemeId: 'cinder-drift',
            transitionPaletteThemeId: 'cinder-drift',
        });
        expect(levelData.at(-1)).toMatchObject({
            id: 60,
            pathPosition: 1,
        });
        expect(progressData).toMatchObject({
            furthestLevel: 3,
            levelProgress: {
                1: {
                    completed: true,
                    stars: 2,
                },
            },
        });
        expect(presentationLayout).toEqual(mode.levelRegistry.getPresentationLayout());
    });
});
