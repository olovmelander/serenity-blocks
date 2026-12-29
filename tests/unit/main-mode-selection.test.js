import {
    afterEach, beforeAll, beforeEach, describe, expect, it, vi,
} from 'vitest';
import { GameModeManager } from '../../src/core/game-modes/GameModeManager.js';

const Stub = vi.hoisted(() => class {});
vi.mock('phaser', () => ({
    default: {
        Game: Stub, WEBGL: 'webgl', AUTO: 'auto', Scale: { FIT: 1, CENTER_BOTH: 1 }, Scene: Stub,
    },
}));
vi.mock('../../src/rendering/phaser/board-juice.js', () => ({ BoardJuice: Stub }));

let SerenityBlocks;

beforeAll(async () => {
    // main.js reads a few browser globals while it loads.
    const element = () => ({
        style: {},
        classList: {
            add() {}, remove() {}, contains: () => false, toggle() {},
        },
        addEventListener() {},
        appendChild() {},
        setAttribute() {},
        querySelector: () => null,
        querySelectorAll: () => [],
    });
    vi.stubGlobal('document', {
        getElementById: () => null,
        querySelector: () => null,
        querySelectorAll: () => [],
        createElement: element,
        addEventListener() {},
        removeEventListener() {},
        body: element(),
        documentElement: element(),
        head: element(),
        readyState: 'loading',
        hidden: false,
    });
    vi.stubGlobal('window', globalThis);
    vi.stubGlobal('addEventListener', () => {});
    vi.stubGlobal('removeEventListener', () => {});
    vi.stubGlobal('dispatchEvent', () => true);
    vi.stubGlobal('location', {
        search: '', hash: '', href: 'http://localhost/', protocol: 'http:', pathname: '/',
    });
    const storage = { getItem: () => null, setItem() {}, removeItem() {} };
    vi.stubGlobal('localStorage', storage);
    vi.stubGlobal('sessionStorage', storage);
    vi.stubGlobal('navigator', { userAgent: 'node', getGamepads: () => [] });
    vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {} }));
    vi.stubGlobal('requestAnimationFrame', () => 0);
    ({ SerenityBlocks } = await import('../../src/main.js'));
});

const overlay = vi.hoisted(() => ({
    showCinematicLoadingOverlay: vi.fn(),
    waitForCinematicLoadingOverlayPresented: vi.fn(),
    setCinematicLoadingProgress: vi.fn(),
    setCinematicLoadingOverlayBuilding: vi.fn(),
    dismissCinematicLoadingOverlay: vi.fn(),
}));

vi.mock('../../src/ui/cinematic-loading-overlay.js', () => overlay);
vi.mock('../../src/ui/boot-warp-startup.js', () => ({ waitForStartupThemeIdle: vi.fn(async () => {}) }));
vi.mock('../../src/ui/intro-animation.js', () => ({ introAnimation: { dismiss: vi.fn() } }));
vi.mock('../../src/core/steam/rich-presence-manager.js', () => ({ richPresenceManager: { initialize: vi.fn() } }));

const deferred = () => {
    let settle;
    const promise = new Promise((resolve) => { settle = resolve; });
    return { promise, settle };
};

describe('mode card startup across overlapping requests', () => {
    let app;
    let manager;
    let select;
    let release;
    let single;
    let replacement;

    beforeEach(() => {
        vi.resetAllMocks();
        const handlers = new Map();
        window.addEventListener = (name, fn) => handlers.set(name, fn);
        let cover;
        document.getElementById = (id) => (id === 'cinematic-loading-overlay' ? cover : null);
        overlay.showCinematicLoadingOverlay.mockImplementation((title) => { cover = { title }; });
        overlay.dismissCinematicLoadingOverlay.mockImplementation(() => { cover = null; });
        app = Object.create(SerenityBlocks.prototype);
        app.cleanupHandlers = [];
        app.startPostMenuRenderer = vi.fn();
        app.modalManager = { hideAll: vi.fn(), show: vi.fn() };
        release = vi.fn();
        app.themeManager = { beginLoadingSurface: () => release };
        app._withStartupBudget = (result) => result;
        manager = new GameModeManager({});
        app.gameModeManager = manager;
        function register(id) {
            const mode = {
                getModeId: () => id,
                getDisplayName: () => id,
                onActivate: vi.fn(() => { mode.isActive = true; }),
                onDeactivate: vi.fn(() => { mode.isActive = false; }),
                onStart: vi.fn(() => { mode.isRunning = true; }),
            };
            manager.registerMode(mode);
            return mode;
        }
        single = register('single');
        replacement = register('infinity');
        app.setupEventListeners();
        select = (mode) => handlers.get('startGameWithMode')({ detail: { mode } });
    });

    afterEach(() => app.cleanupHandlers.forEach((cleanup) => cleanup()));

    function skippedIntro(backgroundMode = 'Specific') {
        app.settingsManager = { get: () => ({ backgroundMode, backgroundTheme: 'neon-district' }) };
        const theme = app.themeManager;
        Object.assign(theme, {
            themesSuspended: true,
            activeThemeName: 'forest',
            themeIntentGeneration: 0,
            getRandomTheme: vi.fn(() => 'sunset'),
            restartLevelJourney: vi.fn(() => 'ocean'),
            switchTheme: vi.fn(async (name) => {
                theme.themeIntentGeneration += 1;
                theme.pendingThemeName = name;
            }),
        });
        return theme;
    }

    it('prepares the shared context before the first world can queue GPU work', async () => {
        const theme = skippedIntro();
        app.webglRenderer = { prepareForThemes: vi.fn() };
        await app.loadInitialTheme();
        expect(app.webglRenderer.prepareForThemes).toHaveBeenCalledBefore(theme.switchTheme);
    });

    it('prepares the shared context before starting the background scene on quick entry', () => {
        app.webglRenderer = { prepareForThemes: vi.fn() };
        app.startBackgroundScene = vi.fn();
        SerenityBlocks.prototype.startPostMenuRenderer.call(app);
        expect(app.webglRenderer.prepareForThemes).toHaveBeenCalledBefore(app.startBackgroundScene);
    });

    it.each([
        ['online-multiplayer', true, 500],
        ['online-multiplayer', false, undefined],
        ['single', true, undefined],
    ])('scopes the quiet-time option to a ready lobby (%s, ready %s)', async (mode, ready, quietMs) => {
        if (mode === 'online-multiplayer') {
            const online = {
                getModeId: () => mode,
                getDisplayName: () => mode,
                onActivate: vi.fn(() => { online.isActive = true; }),
                onStart: vi.fn(() => { online.isRunning = true; }),
            };
            manager.registerMode(online);
        }
        app.themeManager.waitForThemeReady = vi.fn(async () => ready);
        const settle = vi.fn(async () => true);
        app.themeManager.whenLoadingSurfacePipelinesSettled = settle;
        await select(mode);
        expect(settle).toHaveBeenCalled();
        expect(settle.mock.calls[0][1]).toBe(quietMs);
    });

    it.each([
        ['online-multiplayer', false], ['single', true],
    ])('waits for playback at both %s entry gates with the intended fade policy', async (id, waitForFade) => {
        const playback = deferred();
        const sync = vi.fn(() => playback.promise);
        const ready = vi.fn();
        app.soundManager = { ensureTrackPlaybackSynced: sync };
        manager.deps.soundManager = app.soundManager;
        if (id === 'online-multiplayer') {
            const online = {
                ...single,
                getModeId: () => id,
                onActivate: vi.fn(() => { online.isActive = true; }),
                onStart: vi.fn(() => { online.isRunning = true; }),
                onRuntimeReady: ready,
            };
            manager.registerMode(online);
        } else {
            single.onRuntimeReady = ready;
        }
        const card = select(id);
        await vi.waitFor(() => expect(sync).toHaveBeenCalledOnce());
        expect(ready).not.toHaveBeenCalled();
        playback.settle();
        await card;
        expect(ready).toHaveBeenCalledOnce();
        expect(sync.mock.calls.map(([options]) => [options.reason, options.waitForFade ?? true]))
            .toEqual([['mode-start', waitForFade], ['card-start', waitForFade]]);
    });

    it.each([
        ['Specific', 'neon-district'], ['Level', 'ocean'], ['Random', 'sunset'],
    ])('loads the %s choice before a fast online start and skips the late idle load', async (policy, name) => {
        const theme = skippedIntro(policy);
        const online = {
            ...single,
            getModeId: () => 'online-multiplayer',
            onActivate: vi.fn(() => { online.isActive = true; }),
            onStart: vi.fn(() => { online.isRunning = true; }),
        };
        manager.registerMode(online);
        await select('online-multiplayer');
        expect(online.onStart).toHaveBeenCalledOnce();
        expect(theme.switchTheme).toHaveBeenCalledBefore(online.onStart);
        expect(theme.pendingThemeName).toBe(name);
        await app.loadInitialTheme();
        expect(theme.switchTheme).toHaveBeenCalledExactlyOnceWith(name);
        expect(theme.getRandomTheme).toHaveBeenCalledTimes(policy === 'Random' ? 1 : 0);
        expect(theme.restartLevelJourney).toHaveBeenCalledTimes(policy === 'Level' ? 1 : 0);
    });

    function directOnlineStart(theme) {
        theme.startRandomThemeInterval = vi.fn();
        theme.stopRandomThemeInterval = vi.fn();
        app.scheduleDeferredStartupTask = vi.fn();
        app.syncPerformanceMonitorSampling = vi.fn();
        app.initializeGameModeManager();
        manager = app.gameModeManager;
        const online = {
            ...single,
            getModeId: () => 'online-multiplayer',
            onActivate: vi.fn(() => { online.isActive = true; }),
            onStart: vi.fn(() => { online.isRunning = true; }),
            onStop: vi.fn(() => { online.isRunning = false; }),
            onRuntimeReady: vi.fn(),
        };
        manager.registerMode(online);
        theme.resumeThemes = vi.fn(() => { theme.themesSuspended = false; });
        return online;
    }

    it.each([
        ['Specific', 'neon-district'], ['Level', 'ocean'], ['Random', 'sunset'],
    ])('selects the %s world once on direct invite entry before idle startup', async (policy, name) => {
        const theme = skippedIntro(policy);
        const online = directOnlineStart(theme);
        await manager.activateMode(online.getModeId());
        await manager.startCurrentMode({ invite: true, lobbyId: '42' });
        expect(theme.switchTheme).toHaveBeenCalledBefore(theme.resumeThemes);
        expect(theme.resumeThemes).toHaveBeenCalledBefore(online.onRuntimeReady);
        await app.loadInitialTheme();
        expect(theme.switchTheme).toHaveBeenCalledExactlyOnceWith(name);
        expect(theme.getRandomTheme).toHaveBeenCalledTimes(policy === 'Random' ? 1 : 0);
    });

    it('does not resume a world or join after leaving while the initial pick is pending', async () => {
        const theme = skippedIntro('Random');
        const online = directOnlineStart(theme);
        const loading = deferred();
        theme.switchDrainPromise = loading.promise;
        await manager.activateMode(online.getModeId());
        const entering = manager.startCurrentMode({ invite: true, lobbyId: '42' });
        await Promise.resolve();
        await manager.stopCurrentMode();
        loading.settle();
        await entering;
        expect(theme.getRandomTheme).not.toHaveBeenCalled();
        expect(theme.resumeThemes).not.toHaveBeenCalled();
        expect(online.onRuntimeReady).not.toHaveBeenCalled();
    });

    it('joins a pending selection and never replays startup over a later user choice', async () => {
        const theme = skippedIntro('Random');
        const loading = deferred();
        theme.switchDrainPromise = loading.promise;
        const idle = app.loadInitialTheme();
        const card = select('single');
        await Promise.resolve();
        expect(single.onStart).not.toHaveBeenCalled();
        theme.themeIntentGeneration = 1;
        theme.switchDrainPromise = null;
        loading.settle();
        await Promise.all([idle, card]);
        expect(single.onStart).toHaveBeenCalledOnce();
        expect(theme.getRandomTheme).not.toHaveBeenCalled();
        expect(theme.switchTheme).not.toHaveBeenCalled();
    });

    it('does not replace a parked theme, even if a different world is in settings', async () => {
        const theme = skippedIntro();
        theme.pendingThemeName = 'wolfhour';
        await select('infinity');
        await app.loadInitialTheme();
        expect(replacement.onStart).toHaveBeenCalledOnce();
        expect(theme.switchTheme).not.toHaveBeenCalled();
    });

    it('warms only the world selected when the graphics backend becomes ready', async () => {
        const { ThemeManager } = await import('../../src/themes/theme-manager.js');
        const theme = new ThemeManager(null, { assetManager: {} });
        app.themeManager = theme;
        const initialized = [];
        const started = [];
        function Scene(name) {
            this.name = name;
            this.init = () => { initialized.push(name); };
            this.start = () => {
                started.push(name);
                this.hasStarted = true;
            };
            this.pause = () => {
                this.lifecycleState = 'paused';
                this.isPaused = true;
                return true;
            };
            this.cleanup = () => {};
        }
        for (const name of ['forest', 'ocean']) {
            theme.themeRegistry.set(name, async () => ({ default: Scene.bind(null, name) }));
        }
        const frames = vi.spyOn(window, 'requestAnimationFrame').mockImplementation(queueMicrotask);
        const backend = deferred();
        theme.preloadAsyncRenderPipelines = vi.fn(() => backend.promise);
        try {
            await theme.switchTheme('forest');
            const warm = app.warmInitialThemeForFirstEntry();
            await Promise.resolve();
            expect(theme.preloadAsyncRenderPipelines).toHaveBeenCalledOnce();
            await theme.switchTheme('ocean');
            backend.settle();
            await warm;
            expect(initialized).toEqual(['forest', 'ocean']);
            expect(started).toEqual(['ocean']);
            expect(theme.pendingThemeName).toBe('ocean');
            expect(theme.pendingThemeInstance.name).toBe('ocean');
        } finally {
            frames.mockRestore();
            theme.cleanup();
        }
    });

    it('does not request the menu backend once the mode card owns startup', async () => {
        const theme = skippedIntro();
        theme.preloadAsyncRenderPipelines = vi.fn();
        theme.prewarmTheme = vi.fn();
        manager.beginSelection();
        await app.warmInitialThemeForFirstEntry();
        expect(theme.preloadAsyncRenderPipelines).not.toHaveBeenCalled();
        expect(theme.prewarmTheme).not.toHaveBeenCalled();
    });

    it('leaves scene creation to online entry if Play wins the race with backend loading', async () => {
        const theme = skippedIntro();
        const online = directOnlineStart(theme);
        const backend = deferred();
        const cover = deferred();
        theme.preloadAsyncRenderPipelines = vi.fn(() => backend.promise);
        theme.prewarmTheme = vi.fn();
        await app.loadInitialTheme();
        const warm = app.warmInitialThemeForFirstEntry();
        await Promise.resolve();
        expect(theme.preloadAsyncRenderPipelines).toHaveBeenCalledOnce();
        overlay.waitForCinematicLoadingOverlayPresented.mockReturnValueOnce(cover.promise);
        const card = select('online-multiplayer');
        backend.settle();
        await warm;
        expect(online.onActivate).not.toHaveBeenCalled();
        cover.settle();
        await card;
        expect(theme.prewarmTheme).not.toHaveBeenCalled();
        expect(theme.resumeThemes).toHaveBeenCalledOnce();
        expect(online.onRuntimeReady).toHaveBeenCalledOnce();
    });

    it('keeps the latest choice when the previous card is still preparing the theme', async () => {
        const preload = deferred();
        app.themeManager.preloadAsyncRenderPipelines = vi.fn().mockReturnValueOnce(preload.promise);
        const first = select('single');
        await Promise.resolve();
        expect(app.themeManager.preloadAsyncRenderPipelines).toHaveBeenCalledOnce();
        await select('infinity');
        preload.settle();
        await first;
        expect(manager.getCurrentMode()).toBe(replacement);
        expect(replacement.onStart).toHaveBeenCalledOnce();
        expect(single.onActivate).not.toHaveBeenCalled();
        expect(release).toHaveBeenCalledTimes(2);
    });

    it('leaves a replacement cover alone if an earlier activation fails late', async () => {
        const activation = deferred();
        const started = deferred();
        single.onActivate.mockImplementation(async () => {
            started.settle();
            await activation.promise;
            throw new Error('retired card');
        });
        const first = select('single');
        await started.promise;
        const show = deferred();
        overlay.waitForCinematicLoadingOverlayPresented.mockReturnValueOnce(show.promise);
        const second = select('infinity');
        activation.settle();
        await first;
        expect(document.getElementById('cinematic-loading-overlay')).toEqual({ title: 'INFINITY' });
        expect(app.modalManager.show).not.toHaveBeenCalled();
        expect(release).toHaveBeenCalledOnce();
        show.settle();
        await second;
        expect(replacement.onStart).toHaveBeenCalledOnce();
    });

    it('cannot start a replacement mode when a lazy import finishes', async () => {
        const load = deferred();
        const loading = deferred();
        manager.registerModeFactory('single', 'Single', () => {
            loading.settle();
            return load.promise;
        });
        const first = select('single');
        await loading.promise;
        await manager.activateMode('infinity');
        load.settle(Stub);
        await first;
        expect(manager.getCurrentMode()).toBe(replacement);
        expect(replacement.onStart).not.toHaveBeenCalled();
        expect(document.getElementById('cinematic-loading-overlay')).toBeNull();
        expect(release).toHaveBeenCalledOnce();
    });

    it('retires the loading cover when startup is cancelled before a board exists', async () => {
        const show = deferred();
        overlay.waitForCinematicLoadingOverlayPresented.mockReturnValueOnce(show.promise);
        const card = select('single');
        await manager.deactivateCurrentMode();
        show.settle();
        await card;
        expect(manager.getCurrentMode()).toBeNull();
        expect(single.onStart).not.toHaveBeenCalled();
        expect(app.modalManager.hideAll).not.toHaveBeenCalled();
        expect(document.getElementById('cinematic-loading-overlay')).toBeNull();
        expect(release).toHaveBeenCalledOnce();
    });

    it('does not finish another entry after a late theme-ready wait', async () => {
        const ready = deferred();
        const waiting = deferred();
        app.themeManager.waitForThemeReady = vi.fn(() => {
            waiting.settle();
            return ready.promise;
        });
        const first = select('single');
        await waiting.promise;
        await manager.activateMode('infinity');
        expect(release).toHaveBeenCalledOnce();
        expect(app.themeManager.waitForThemeReady.mock.calls[0][1].aborted).toBe(true);
        overlay.showCinematicLoadingOverlay('OTHER');
        ready.settle();
        await first;
        expect(overlay.setCinematicLoadingProgress).toHaveBeenLastCalledWith('started');
        expect(document.getElementById('cinematic-loading-overlay')).toEqual({ title: 'OTHER' });
        expect(release).toHaveBeenCalledOnce();
    });

    it('still returns to the menu on an error in the current request', async () => {
        single.onActivate.mockRejectedValueOnce(new Error('current failure'));
        await select('single');
        expect(manager.getCurrentMode()).toBeNull();
        expect(app.modalManager.show).toHaveBeenCalledExactlyOnceWith('start');
        expect(document.getElementById('cinematic-loading-overlay')).toBeNull();
        expect(release).toHaveBeenCalledOnce();
    });
});

describe('application menu and input ownership', () => {
    it('releases replay, menu and controller listeners and dispatches each button once', async () => {
        const { EVENTS, eventBus } = await import('../../src/events/event-bus.js');
        const { ModalManager } = await import('../../src/ui/modals.js');
        const oldWindow = window;
        vi.stubGlobal('window', new EventTarget());
        const nodes = {
            'next-track-btn': new EventTarget(),
            'random-theme-btn': new EventTarget(),
            'open-replays-btn': new EventTarget(),
        };
        vi.spyOn(document, 'getElementById').mockImplementation((id) => nodes[id] ?? null);
        vi.spyOn(await import('../../src/ui/settings.js'), 'initializeSettingsUI').mockImplementation(() => {});
        vi.spyOn(await import('../../src/ui/controls.js'), 'setupKeyboardControls').mockImplementation(() => {});
        const app = {
            cleanupHandlers: [],
            gamepadController: { setGameActions: vi.fn() },
            settingsManager: { get: () => ({}) },
            modalManager: Object.assign(Object.create(ModalManager.prototype), {
                modals: {}, menuCoverage: { destroy: vi.fn() },
            }),
            soundManager: { nextTrack: vi.fn() },
            switchToRandomTheme: vi.fn(),
            updateGamepadStatusDisplay: vi.fn(),
            _returnToMainMenu: vi.fn(),
            _playDemoData: vi.fn().mockResolvedValue(),
        };
        try {
            SerenityBlocks.prototype.setupUI.call(app);
            SerenityBlocks.prototype.exposeGlobalControls.call(app);
            const show = vi.spyOn(app.demoBrowser, 'show').mockImplementation(() => {});
            const useMenu = () => {
                Object.values(nodes).forEach((node) => node.dispatchEvent(new Event('click')));
                eventBus.emit(EVENTS.EXIT_TO_MAIN_MENU);
                eventBus.emit(EVENTS.OPEN_DEMO_BROWSER);
                eventBus.emit(EVENTS.PLAY_DEMO, { demo: { id: 8 } });
                window.dispatchEvent(new Event('gamepadStatusChanged'));
            };
            useMenu();
            app.cleanupHandlers.splice(0).forEach((release) => release());
            app.modalManager.destroy();
            useMenu();
            expect(show).toHaveBeenCalledTimes(2);
            expect(app._playDemoData).toHaveBeenCalledOnce();
            expect(app._returnToMainMenu).toHaveBeenCalledOnce();
            expect(app.updateGamepadStatusDisplay).toHaveBeenCalledTimes(2); // initial and one reconnect
            expect(app.soundManager.nextTrack).toHaveBeenCalledOnce();
            expect(app.switchToRandomTheme).toHaveBeenCalledOnce();
        } finally {
            vi.restoreAllMocks();
            vi.stubGlobal('window', oldWindow);
        }
    });
});

describe('desktop diagnostics ownership', () => {
    it.each(['newer observation', 'shutdown'])('ignores late bootstrap results after %s', async (reason) => {
        const { performanceMonitor } = await import('../../src/utils/performance-monitor.js');
        const record = vi.spyOn(performanceMonitor, 'setDesktopGpuDiagnostics').mockImplementation(() => {});
        const health = deferred();
        const info = deferred();
        const bridge = {
            getGPUHealth: () => health.promise,
            getGPUDiagnostics: () => info.promise,
            onRuntimeEvent: vi.fn(() => vi.fn()),
        };
        const oldWindow = window;
        vi.stubGlobal('window', { electronAPI: bridge });
        document.body.dataset = {};
        const app = {
            cleanupHandlers: [],
            resolveDesktopPerformancePolicy: vi.fn(() => ({})),
            applyDesktopPerformancePolicy: vi.fn().mockResolvedValue(),
        };
        try {
            SerenityBlocks.prototype.setupObservabilityHooks.call(app);
            const [receive] = bridge.onRuntimeEvent.mock.calls[0];
            const shutdown = () => {
                app.isCleaningUp = true;
                app.cleanupHandlers.splice(0).forEach((fn) => fn());
            };
            if (reason === 'newer observation') {
                receive({ type: 'gpu-health-updated', gpuHealth: { status: 'healthy' } });
                receive({ type: 'gpu-info-updated', diagnostics: { adapter: 'current' } });
            } else {
                shutdown();
            }
            health.settle({ status: 'unsafe' });
            info.settle({ adapter: 'old' });
            await Promise.all([health.promise, info.promise]);
            expect(record).not.toHaveBeenCalledWith({ adapter: 'old' });
            if (reason === 'newer observation') {
                expect(record).toHaveBeenCalledExactlyOnceWith({ adapter: 'current' });
                expect(window.desktopRuntimeConfig.gpuHealth.status).toBe('healthy');
                const replacement = {};
                window.runtimeValidation = replacement;
                shutdown();
                expect(window.runtimeValidation).toBe(replacement);
            } else {
                expect(window.desktopRuntimeConfig).toBeUndefined();
                expect(window.runtimeValidation).toBeUndefined();
            }
        } finally {
            vi.restoreAllMocks();
            vi.stubGlobal('window', oldWindow);
        }
    });
});
