import {
    afterEach,
    describe,
    expect,
    it,
    vi,
} from 'vitest';
import { ThemeManager } from '../../src/themes/theme-manager.js';

class TestThemeManager extends ThemeManager {
    initializeRegistry() {}
}

function deferred() {
    let resolve;
    let reject;
    const promise = new Promise((resolvePromise, rejectPromise) => {
        resolve = resolvePromise;
        reject = rejectPromise;
    });
    return { promise, reject, resolve };
}

function makeRenderer(overrides = {}) {
    return {
        cleanup: vi.fn(),
        clearThemeResources: vi.fn(),
        loadTheme: vi.fn(),
        ...overrides,
    };
}

function makeManager(renderer = makeRenderer(), options = {}) {
    return new TestThemeManager(renderer, {
        assetManager: {},
        audioManager: null,
        ...options,
    });
}

function makeRuntimeTheme(name = 'forest') {
    return {
        name,
        hasStarted: false,
        isActive: false,
        isPaused: false,
        lifecycleGeneration: 0,
        lifecycleState: 'initialized',
        scene: { children: [] },
        camera: {},
        cleanup: vi.fn(function cleanup() {
            this.isActive = false;
            this.isPaused = false;
            this.lifecycleState = 'stopped';
            this.cleanupComplete = true;
        }),
        pause: vi.fn(function pause() {
            this.isActive = false;
            this.isPaused = true;
            this.lifecycleState = 'paused';
            return true;
        }),
    };
}

// A theme parked the way BaseTheme parks one: pause() keeps isActive true (the mock above
// clears it, which is why no test caught a second suspension disposing a parked theme).
function makeParkedTheme(name = 'forest') {
    const theme = makeRuntimeTheme(name);
    Object.assign(theme, {
        hasStarted: true,
        isActive: true,
        isPaused: true,
        lifecycleState: 'paused',
    });
    theme.pause = vi.fn(function pause() {
        if (!this.isActive || this.isPaused) return false;
        this.isPaused = true;
        this.lifecycleState = 'paused';
        return true;
    });
    theme.resume = vi.fn(function resume() {
        this.isPaused = false;
        this.lifecycleState = 'running';
        return true;
    });
    theme.restartRenderLoop = vi.fn();
    theme.stop = vi.fn(function stop() {
        this.isActive = false;
        this.isPaused = false;
        this.lifecycleState = 'stopped';
    });
    theme.releaseManagedGpuResources = vi.fn();
    return theme;
}

function parkAsPending(manager, theme, name = theme.name) {
    manager.themesSuspended = true;
    manager.pendingThemeInstance = theme;
    manager.pendingThemeName = name;
    manager.activeThemeName = name;
    manager.themeInstances.set(name, theme);
    manager.themeLRU = [name];
}

afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
});

describe('ThemeManager lifecycle race safety', () => {
    it('invalidates async lifecycle ownership before a throwing theme cleanup override', () => {
        const clearThemeResources = vi.fn(() => {
            throw new Error('renderer clear failed');
        });
        const manager = makeManager(makeRenderer({ clearThemeResources }));
        const observedDuringCleanup = [];
        const theme = {
            name: 'forest',
            lifecycleGeneration: 7,
            lifecycleState: 'starting',
            isActive: true,
            isPaused: false,
            cleanup: vi.fn(function cleanup() {
                observedDuringCleanup.push({
                    generation: this.lifecycleGeneration,
                    isActive: this.isActive,
                    lifecycleState: this.lifecycleState,
                });
                throw new Error('bespoke cleanup failed');
            }),
            stop: vi.fn(),
            cancelAnimationFrames: vi.fn(),
            clearTrackedResources: vi.fn(),
            clearEventUnsubscribers: vi.fn(),
            removeCommonResizeHandlers: vi.fn(),
            removeRendererResilience: vi.fn(),
            releaseManagedGpuResources: vi.fn(),
        };
        manager.activeTheme = theme;
        manager.activeThemeName = 'forest';
        manager.themeInstances.set('forest', theme);
        manager.themeLRU = ['forest'];

        expect(() => manager.disposeThemeInstance(theme, 'forest', {
            removeFromCache: true,
        })).not.toThrow();

        expect(observedDuringCleanup).toEqual([{
            generation: 8,
            isActive: true,
            lifecycleState: 'stopping',
        }]);
        expect(theme.stop).toHaveBeenCalledTimes(1);
        expect(theme.cleanupComplete).toBe(true);
        expect(theme.lifecycleState).toBe('stopped');
        expect(manager.activeTheme).toBeNull();
        expect(manager.themeInstances.has('forest')).toBe(false);
        expect(clearThemeResources).toHaveBeenCalledTimes(1);
    });

    it('finishes terminal cleanup when audio, renderer clearing, and renderer cleanup throw', () => {
        const renderer = makeRenderer({
            clearThemeResources: vi.fn(() => {
                throw new Error('clear failed');
            }),
            cleanup: vi.fn(() => {
                throw new Error('renderer cleanup failed');
            }),
        });
        const audioManager = {
            stopBackgroundMusic: vi.fn(() => {
                throw new Error('audio cleanup failed');
            }),
        };
        const manager = makeManager(renderer, { audioManager });
        const theme = makeRuntimeTheme();
        theme.isActive = true;
        theme.lifecycleState = 'running';
        manager.activeTheme = theme;
        manager.activeThemeName = 'forest';
        manager.pendingThemeInstance = theme;
        manager.pendingThemeName = 'forest';
        manager.themeInstances.set('forest', theme);

        expect(() => manager.cleanup()).not.toThrow();

        expect(audioManager.stopBackgroundMusic).toHaveBeenCalledTimes(1);
        expect(theme.cleanup).toHaveBeenCalledTimes(1);
        expect(renderer.clearThemeResources).toHaveBeenCalledTimes(1);
        expect(renderer.cleanup).toHaveBeenCalledTimes(1);
        expect(manager.themeInstances.size).toBe(0);
        expect(manager.activeTheme).toBeNull();
        expect(manager.activeThemeName).toBeNull();
        expect(manager.pendingThemeInstance).toBeNull();
        expect(manager.webglRenderer).toBeNull();
        expect(manager.isDisposed).toBe(true);
    });

    it('does not construct a theme when cleanup cancels its in-flight module import', async () => {
        const importGate = deferred();
        const construct = vi.fn();
        function ImportedAfterCleanupTheme() {
            construct();
        }
        ImportedAfterCleanupTheme.prototype.init = async () => true;
        const manager = makeManager();
        const importer = vi.fn(() => importGate.promise);
        manager.themeRegistry.set('forest', importer);

        const load = manager.loadTheme('forest', true);
        await vi.waitFor(() => expect(importer).toHaveBeenCalledTimes(1));

        manager.cleanup();
        importGate.resolve({ default: ImportedAfterCleanupTheme });

        await expect(load).rejects.toThrow('module import was cancelled');
        expect(construct).not.toHaveBeenCalled();
        expect(manager.themeInstances.size).toBe(0);
    });

    it('never constructs and self-evicts a candidate when a cap=1 cache protects the active theme', async () => {
        const construct = vi.fn();
        function OceanTheme() {
            construct();
            this.name = 'ocean';
        }
        OceanTheme.prototype.init = async () => true;
        const manager = makeManager();
        const forest = makeRuntimeTheme('forest');
        forest.isActive = true;
        forest.lifecycleState = 'running';
        manager.maxCachedThemes = 1;
        manager.activeTheme = forest;
        manager.activeThemeName = 'forest';
        manager.themeInstances.set('forest', forest);
        manager.themeLRU = ['forest'];
        const importer = vi.fn(async () => ({ default: OceanTheme }));
        manager.themeRegistry.set('ocean', importer);

        await expect(manager.loadTheme('ocean', true)).rejects.toThrow(
            'Theme cache has no safe capacity',
        );

        expect(importer).not.toHaveBeenCalled();
        expect(construct).not.toHaveBeenCalled();
        expect(manager.activeTheme).toBe(forest);
        expect(manager.themeInstances.get('forest')).toBe(forest);
        expect(manager.themeInstances.has('ocean')).toBe(false);
    });

    it('cancels and reaps a prewarm whose asynchronous start times out', async () => {
        vi.useFakeTimers();
        const startGate = deferred();
        const theme = makeRuntimeTheme();
        theme.start = vi.fn(function start() {
            const startGeneration = ++this.lifecycleGeneration;
            this.isActive = true;
            this.lifecycleState = 'starting';
            return startGate.promise.then(() => {
                if (startGeneration !== this.lifecycleGeneration || !this.isActive) {
                    this.lifecycleState = 'stopped';
                    return false;
                }
                this.hasStarted = true;
                this.lifecycleState = 'running';
                return true;
            });
        });
        const manager = makeManager();
        manager.themesSuspended = true;
        manager.themeInstances.set('forest', theme);
        manager.themeLRU = ['forest'];
        manager.loadTheme = vi.fn(async () => theme);

        const prewarm = manager.prewarmTheme('forest', {
            maxWarmMs: 0,
            postWarmFrames: 0,
        });
        await Promise.resolve();
        await Promise.resolve();
        expect(theme.lifecycleState).toBe('starting');

        // Forest is a heavy-GPU theme: its lifecycle steps are given 20 s, not 10.
        await vi.advanceTimersByTimeAsync(20_001);
        await expect(prewarm).resolves.toBe(false);

        expect(theme.cleanup).toHaveBeenCalledTimes(1);
        expect(theme.isActive).toBe(false);
        expect(theme.lifecycleState).toBe('stopped');
        expect(manager.themeInstances.has('forest')).toBe(false);
        expect(manager.pendingThemeInstance).toBeNull();
        expect(manager.isTransitioning).toBe(false);

        startGate.resolve();
        await Promise.resolve();
        await Promise.resolve();
        expect(theme.isActive).toBe(false);
        expect(theme.lifecycleState).toBe('stopped');
    });

    it('bounds a missing animation frame and disposes the abandoned prewarm', async () => {
        vi.useFakeTimers();
        vi.stubGlobal('requestAnimationFrame', vi.fn(() => 1));
        const theme = makeRuntimeTheme();
        theme.start = vi.fn(async function start() {
            this.hasStarted = true;
            this.isActive = true;
            this.lifecycleState = 'running';
            return true;
        });
        const manager = makeManager();
        manager.themesSuspended = true;
        manager.themeInstances.set('forest', theme);
        manager.themeLRU = ['forest'];
        manager.loadTheme = vi.fn(async () => theme);

        const prewarm = manager.prewarmTheme('forest', {
            maxWarmMs: 5_000,
            postWarmFrames: 0,
        });
        await Promise.resolve();
        await Promise.resolve();
        await vi.advanceTimersByTimeAsync(1_001);

        await expect(prewarm).resolves.toBe(false);
        expect(theme.cleanup).toHaveBeenCalledTimes(1);
        expect(manager.themeInstances.has('forest')).toBe(false);
        expect(manager.isTransitioning).toBe(false);
    });

    it('bounds final shader compilation and then drains a queued user switch', async () => {
        vi.useFakeTimers();
        const compileAsync = vi.fn(() => new Promise(() => {}));
        const theme = makeRuntimeTheme();
        theme.renderer = { compileAsync };
        theme.start = vi.fn(async function start() {
            this.hasStarted = true;
            this.isActive = true;
            this.lifecycleState = 'running';
            return true;
        });
        const manager = makeManager();
        manager.themesSuspended = true;
        manager.themeInstances.set('forest', theme);
        manager.themeLRU = ['forest'];
        manager.loadTheme = vi.fn(async () => theme);
        manager.performThemeSwitch = vi.fn(async (themeName) => {
            manager.activeThemeName = themeName;
            manager.activeTheme = { name: themeName };
            return themeName;
        });

        const prewarm = manager.prewarmTheme('forest', {
            maxWarmMs: 0,
            postWarmFrames: 0,
        });
        await vi.waitFor(() => expect(compileAsync).toHaveBeenCalledTimes(1));
        const switchOutcome = manager.switchTheme('ocean');

        await vi.advanceTimersByTimeAsync(3_001);

        await expect(prewarm).resolves.toBe(false);
        await expect(switchOutcome).resolves.toBe('ocean');
        expect(manager.performThemeSwitch).toHaveBeenCalledWith('ocean', null);
        expect(theme.cleanup).toHaveBeenCalledTimes(1);
        expect(manager.activeThemeName).toBe('ocean');
        expect(manager.isTransitioning).toBe(false);
    });

    it('cleanup during prewarm stabilization prevents late state publication', async () => {
        let frameCallback;
        vi.stubGlobal('requestAnimationFrame', vi.fn((callback) => {
            frameCallback = callback;
            return 1;
        }));
        const theme = makeRuntimeTheme();
        theme.start = vi.fn(async function start() {
            this.hasStarted = true;
            this.isActive = true;
            this.lifecycleState = 'running';
            return true;
        });
        const manager = makeManager();
        manager.themesSuspended = true;
        manager.themeInstances.set('forest', theme);
        manager.themeLRU = ['forest'];
        manager.loadTheme = vi.fn(async () => theme);

        const prewarm = manager.prewarmTheme('forest', {
            maxWarmMs: 5_000,
            postWarmFrames: 0,
        });
        await vi.waitFor(() => expect(frameCallback).toBeTypeOf('function'));

        manager.cleanup();
        frameCallback();

        await expect(prewarm).resolves.toBe(false);
        expect(theme.cleanup).toHaveBeenCalledTimes(1);
        expect(manager.pendingThemeInstance).toBeNull();
        expect(manager.activeThemeName).toBeNull();
        expect(manager.isDisposed).toBe(true);
        expect(manager.isTransitioning).toBe(false);
    });

    it('suspension wins even when activation began while already marked suspended', async () => {
        const startGate = deferred();
        const theme = makeRuntimeTheme('ocean');
        theme.start = vi.fn(async function start() {
            this.isActive = true;
            this.lifecycleState = 'starting';
            await startGate.promise;
            // Model a legacy override that completes successfully after stop().
            this.isActive = true;
            this.lifecycleState = 'running';
            return true;
        });
        theme.stop = vi.fn(function stop() {
            this.isActive = false;
            this.isPaused = false;
            this.lifecycleState = 'stopped';
        });
        theme.releaseManagedGpuResources = vi.fn();
        const manager = makeManager();
        manager.themesSuspended = true;
        manager.pendingThemeInstance = theme;
        manager.pendingThemeName = 'ocean';
        manager.themeInstances.set('ocean', theme);
        manager.themeLRU = ['ocean'];

        const activation = manager.activateThemeInstance(theme, 'ocean');
        await vi.waitFor(() => expect(theme.lifecycleState).toBe('starting'));

        manager.suspendThemes();
        startGate.resolve();

        await expect(activation).resolves.toBe('ocean');
        expect(theme.cleanup).toHaveBeenCalledTimes(1);
        expect(theme.stop).toHaveBeenCalledTimes(1);
        expect(theme.releaseManagedGpuResources).toHaveBeenCalledTimes(1);
        expect(theme.isActive).toBe(false);
        expect(theme.lifecycleState).toBe('stopped');
        expect(manager.activeTheme).toBeNull();
        expect(manager.pendingThemeInstance).toBeNull();
        expect(manager.pendingThemeName).toBe('ocean');
        expect(manager.themeInstances.has('ocean')).toBe(false);
        expect(manager.themesSuspended).toBe(true);
    });

    it('resumes with a fresh identity so an older suspended start cannot overwrite it', async () => {
        const firstStart = deferred();
        const oldTheme = makeRuntimeTheme('ocean');
        const staleRenderer = {
            setAnimationLoop: vi.fn(),
            dispose: vi.fn(),
            domElement: null,
        };
        oldTheme.start = vi.fn(async function start() {
            this.isActive = true;
            this.lifecycleState = 'starting';
            await firstStart.promise;
            this.renderer = staleRenderer;
            this.hasStarted = true;
            this.isActive = true;
            this.lifecycleState = 'running';
            return true;
        });
        oldTheme.stop = vi.fn(function stop() {
            this.isActive = false;
            this.isPaused = false;
            this.lifecycleState = 'stopped';
        });
        oldTheme.releaseManagedGpuResources = vi.fn();
        const freshRenderer = {
            setAnimationLoop: vi.fn(),
            dispose: vi.fn(),
            domElement: null,
        };
        const freshTheme = makeRuntimeTheme('ocean');
        freshTheme.start = vi.fn(async function start() {
            this.renderer = freshRenderer;
            this.hasStarted = true;
            this.isActive = true;
            this.lifecycleState = 'running';
            return true;
        });
        const manager = makeManager();
        manager.themesSuspended = true;
        manager.pendingThemeInstance = oldTheme;
        manager.pendingThemeName = 'ocean';
        manager.themeInstances.set('ocean', oldTheme);
        manager.themeLRU = ['ocean'];
        manager.loadTheme = vi.fn(async () => {
            manager.themeInstances.set('ocean', freshTheme);
            manager.themeLRU = ['ocean'];
            return freshTheme;
        });

        const oldActivation = manager.activateThemeInstance(oldTheme, 'ocean');
        await vi.waitFor(() => expect(oldTheme.start).toHaveBeenCalledTimes(1));
        manager.suspendThemes();

        const resumedActivation = manager.resumeThemes();
        await resumedActivation;

        expect(manager.loadTheme).toHaveBeenCalledWith('ocean');
        expect(manager.activeTheme).toBe(freshTheme);
        expect(freshTheme.lifecycleState).toBe('running');
        expect(freshTheme.renderer).toBe(freshRenderer);
        expect(oldTheme.cleanup).toHaveBeenCalledTimes(1);

        firstStart.resolve();
        await oldActivation;

        expect(manager.activeTheme).toBe(freshTheme);
        expect(manager.activeThemeName).toBe('ocean');
        expect(freshTheme.isActive).toBe(true);
        expect(freshTheme.lifecycleState).toBe('running');
        expect(freshTheme.renderer).toBe(freshRenderer);
        expect(freshRenderer.dispose).not.toHaveBeenCalled();
        expect(staleRenderer.dispose).toHaveBeenCalledTimes(1);
        expect(oldTheme.renderer).toBeNull();
        expect(oldTheme.isActive).toBe(false);
    });

    it('replaces a failed active runtime with a fresh identity instead of same-name short-circuiting', async () => {
        const failedTheme = makeRuntimeTheme('forest');
        failedTheme.isActive = false;
        failedTheme.lifecycleState = 'failed';
        const freshTheme = makeRuntimeTheme('forest');
        freshTheme.start = vi.fn(async function start() {
            this.hasStarted = true;
            this.isActive = true;
            this.lifecycleState = 'running';
            return true;
        });
        const manager = makeManager();
        manager.themesSuspended = false;
        manager.activeTheme = failedTheme;
        manager.activeThemeName = 'forest';
        manager.themeInstances.set('forest', failedTheme);
        manager.themeLRU = ['forest'];
        manager.loadTheme = vi.fn(async () => {
            manager.themeInstances.set('forest', freshTheme);
            manager.themeLRU = ['forest'];
            return freshTheme;
        });

        manager.handleThemeRuntimeFailure(
            failedTheme,
            'forest',
            new Error('context recovery failed'),
        );

        await vi.waitFor(() => expect(manager.activeTheme).toBe(freshTheme));
        expect(failedTheme.cleanup).toHaveBeenCalledTimes(1);
        expect(manager.loadTheme).toHaveBeenCalledWith('forest');
        expect(freshTheme.start).toHaveBeenCalledTimes(1);
        expect(manager.activeThemeName).toBe('forest');
        expect(manager.themeInstances.get('forest')).toBe(freshTheme);
    });

    it('does not let a late resume load overwrite a newer user theme selection', async () => {
        const oceanLoad = deferred();
        const oceanTheme = makeRuntimeTheme('ocean');
        const forestTheme = makeRuntimeTheme('forest');
        forestTheme.start = vi.fn(async function start() {
            this.hasStarted = true;
            this.isActive = true;
            this.lifecycleState = 'running';
            return true;
        });
        const manager = makeManager();
        manager.themesSuspended = true;
        manager.activeThemeName = 'ocean';
        manager.pendingThemeName = 'ocean';
        manager.pendingThemeInstance = null;
        manager.loadTheme = vi.fn(async (themeName) => {
            const theme = themeName === 'ocean'
                ? await oceanLoad.promise
                : forestTheme;
            manager.themeInstances.set(themeName, theme);
            if (!manager.themeLRU.includes(themeName)) {
                manager.themeLRU.push(themeName);
            }
            return theme;
        });

        const staleResume = manager.resumeThemes();
        await vi.waitFor(() => expect(manager.loadTheme).toHaveBeenCalledWith('ocean'));

        await expect(manager.switchTheme('forest')).resolves.toBe('forest');
        expect(manager.pendingThemeInstance).toBe(forestTheme);
        expect(manager.pendingThemeName).toBe('forest');
        expect(manager.themesSuspended).toBe(true);

        oceanLoad.resolve(oceanTheme);
        await staleResume;

        expect(oceanTheme.cleanup).toHaveBeenCalledTimes(1);
        expect(manager.themeInstances.has('ocean')).toBe(false);
        expect(manager.activeTheme).toBe(forestTheme);
        expect(manager.activeThemeName).toBe('forest');
        expect(forestTheme.start).toHaveBeenCalledTimes(1);
        expect(forestTheme.lifecycleState).toBe('running');
        expect(manager.themesSuspended).toBe(false);
    });

    it('does not dispose a shared resume load owned by a newer same-name selection', async () => {
        const oceanLoad = deferred();
        const oceanTheme = makeRuntimeTheme('ocean');
        oceanTheme.start = vi.fn(async function start() {
            this.hasStarted = true;
            this.isActive = true;
            this.lifecycleState = 'running';
            return true;
        });
        const manager = makeManager();
        manager.themesSuspended = true;
        manager.activeThemeName = 'ocean';
        manager.pendingThemeName = 'ocean';
        manager.pendingThemeInstance = null;
        manager.loadTheme = vi.fn(async (themeName) => {
            const theme = await oceanLoad.promise;
            manager.themeInstances.set(themeName, theme);
            manager.themeLRU = [themeName];
            return theme;
        });

        const staleResume = manager.resumeThemes();
        await vi.waitFor(() => expect(manager.loadTheme).toHaveBeenCalledTimes(1));
        manager.suspendThemes();
        const newerSelection = manager.switchTheme('ocean');
        await vi.waitFor(() => expect(manager.loadTheme).toHaveBeenCalledTimes(2));

        oceanLoad.resolve(oceanTheme);
        await Promise.all([staleResume, newerSelection]);

        expect(oceanTheme.cleanup).not.toHaveBeenCalled();
        expect(manager.disposedThemeInstances.has(oceanTheme)).toBe(false);
        expect(manager.themeInstances.get('ocean')).toBe(oceanTheme);
        expect(manager.activeTheme).toBe(oceanTheme);
        expect(manager.activeThemeName).toBe('ocean');
        expect(oceanTheme.start).toHaveBeenCalledTimes(1);
        expect(manager.themesSuspended).toBe(false);
    });

    it('waits for a suspended user switch before choosing which theme to resume', async () => {
        const oceanLoad = deferred();
        const forestTheme = makeRuntimeTheme('forest');
        forestTheme.start = vi.fn();
        const oceanTheme = makeRuntimeTheme('ocean');
        oceanTheme.start = vi.fn(async function start() {
            this.hasStarted = true;
            this.isActive = true;
            this.lifecycleState = 'running';
            return true;
        });
        const manager = makeManager();
        manager.themesSuspended = true;
        manager.activeThemeName = 'forest';
        manager.pendingThemeName = 'forest';
        manager.pendingThemeInstance = forestTheme;
        manager.themeInstances.set('forest', forestTheme);
        manager.themeLRU = ['forest'];
        manager.loadTheme = vi.fn(async (themeName) => {
            expect(themeName).toBe('ocean');
            const theme = await oceanLoad.promise;
            manager.themeInstances.set(themeName, theme);
            manager.themeLRU = [themeName];
            return theme;
        });

        const newerSelection = manager.switchTheme('ocean');
        await vi.waitFor(() => expect(manager.loadTheme).toHaveBeenCalledWith('ocean'));
        const resumedActivation = manager.resumeThemes();

        expect(forestTheme.start).not.toHaveBeenCalled();
        expect(manager.loadTheme).toHaveBeenCalledTimes(1);

        oceanLoad.resolve(oceanTheme);
        await Promise.all([newerSelection, resumedActivation]);

        expect(forestTheme.start).not.toHaveBeenCalled();
        expect(forestTheme.cleanup).toHaveBeenCalledTimes(1);
        expect(manager.loadTheme).toHaveBeenCalledTimes(1);
        expect(manager.activeTheme).toBe(oceanTheme);
        expect(manager.activeThemeName).toBe('ocean');
        expect(oceanTheme.start).toHaveBeenCalledTimes(1);
        expect(oceanTheme.lifecycleState).toBe('running');
        expect(manager.themesSuspended).toBe(false);
    });

    it('keeps a parked prewarm through a second suspension and quick-resumes it', async () => {
        const theme = makeParkedTheme('forest');
        const manager = makeManager();
        parkAsPending(manager, theme);
        manager.loadTheme = vi.fn();

        // Boot: the prewarm parked forest; the menu's show('start') suspends again.
        manager.suspendThemes();

        expect(theme.cleanup).not.toHaveBeenCalled();
        expect(manager.pendingThemeInstance).toBe(theme);
        expect(manager.themeInstances.get('forest')).toBe(theme);
        expect(manager.themesSuspended).toBe(true);

        await manager.resumeThemes();

        expect(manager.loadTheme).not.toHaveBeenCalled();
        expect(theme.resume).toHaveBeenCalledTimes(1);
        expect(theme.restartRenderLoop).toHaveBeenCalledTimes(1);
        expect(manager.activeTheme).toBe(theme);
        expect(manager.pendingThemeInstance).toBeNull();
        expect(manager.themesSuspended).toBe(false);
        expect(theme.cleanup).not.toHaveBeenCalled();
    });

    it('lets go of a suspended theme on request, and resumes its name on a fresh identity', async () => {
        const theme = makeParkedTheme('koi-pond');
        const manager = makeManager();
        parkAsPending(manager, theme);
        manager.activeThemeName = 'koi-pond';
        manager.themeInstances.set('koi-pond', theme);
        manager.themeLRU = ['koi-pond'];

        expect(manager.releaseSuspendedTheme()).toBe(true);

        expect(theme.cleanup).toHaveBeenCalledTimes(1);
        expect(manager.themeInstances.has('koi-pond')).toBe(false);
        expect(manager.pendingThemeInstance).toBeNull();
        expect(manager.pendingThemeName).toBe('koi-pond');
        expect(manager.activeThemeName).toBe('koi-pond');
        expect(manager.themesSuspended).toBe(true);
        // Nothing left to let go.
        expect(manager.releaseSuspendedTheme()).toBe(false);
        expect(theme.cleanup).toHaveBeenCalledTimes(1);

        // The next theme start finds nothing to dispose first: the old one is already gone.
        const fresh = makeParkedTheme('koi-pond');
        Object.assign(fresh, {
            hasStarted: false, isActive: false, isPaused: false, lifecycleState: 'initialized',
        });
        fresh.start = vi.fn(async function start() {
            this.isActive = true;
            this.hasStarted = true;
            this.lifecycleState = 'running';
            return true;
        });
        manager.loadTheme = vi.fn(async () => {
            manager.themeInstances.set('koi-pond', fresh);
            return fresh;
        });
        await manager.resumeThemes();
        expect(manager.loadTheme).toHaveBeenCalledWith('koi-pond');
        expect(manager.activeTheme).toBe(fresh);
        expect(fresh.start).toHaveBeenCalledTimes(1);
    });

    it('lets nothing go while a theme is active, while not suspended, or while the theme is starting', () => {
        const running = makeParkedTheme('ocean');
        Object.assign(running, { isPaused: false, lifecycleState: 'running' });
        const live = makeManager();
        live.themesSuspended = false;
        live.activeTheme = running;
        live.activeThemeName = 'ocean';
        expect(live.releaseSuspendedTheme()).toBe(false);
        expect(running.cleanup).not.toHaveBeenCalled();

        const empty = makeManager();
        empty.themesSuspended = true;
        expect(empty.releaseSuspendedTheme()).toBe(false);

        const starting = makeParkedTheme('ocean');
        const busy = makeManager();
        parkAsPending(busy, starting);
        busy.activationsInFlight.set(starting, Promise.resolve());
        expect(busy.releaseSuspendedTheme()).toBe(false);
        expect(starting.cleanup).not.toHaveBeenCalled();
        expect(busy.pendingThemeInstance).toBe(starting);
    });

    it('lets go of the theme it was given and no other', () => {
        const held = makeParkedTheme('koi-pond');
        const manager = makeManager();
        parkAsPending(manager, held);
        manager.activeThemeName = 'koi-pond';
        const token = manager.getSuspendedTheme();
        expect(token).toBe(held);

        // Another theme was parked since the token was read: not the caller's to let go.
        const parkedSince = makeParkedTheme('ocean');
        parkAsPending(manager, parkedSince);
        expect(manager.releaseSuspendedTheme(token)).toBe(false);
        expect(parkedSince.cleanup).not.toHaveBeenCalled();
        expect(manager.pendingThemeInstance).toBe(parkedSince);

        parkAsPending(manager, held);
        expect(manager.releaseSuspendedTheme(token)).toBe(true);
        expect(held.cleanup).toHaveBeenCalledTimes(1);
        expect(manager.getSuspendedTheme()).toBeNull();

        // No token while a theme is active or nothing is suspended.
        const running = makeParkedTheme('ocean');
        const live = makeManager();
        live.themesSuspended = false;
        live.activeTheme = running;
        expect(live.getSuspendedTheme()).toBeNull();
    });

    it('keeps the running theme through an exit that suspends twice', async () => {
        const theme = makeParkedTheme('ocean');
        Object.assign(theme, { isPaused: false, lifecycleState: 'running' });
        const manager = makeManager();
        manager.themesSuspended = false;
        manager.activeTheme = theme;
        manager.activeThemeName = 'ocean';
        manager.themeInstances.set('ocean', theme);
        manager.themeLRU = ['ocean'];
        manager.loadTheme = vi.fn();

        // "Change mode": stopCurrentMode suspends, then show('start') suspends again.
        manager.suspendThemes();
        manager.suspendThemes();

        expect(theme.pause).toHaveBeenCalledTimes(1);
        expect(theme.cleanup).not.toHaveBeenCalled();
        expect(manager.pendingThemeInstance).toBe(theme);

        await manager.resumeThemes();

        expect(manager.loadTheme).not.toHaveBeenCalled();
        expect(theme.resume).toHaveBeenCalledTimes(1);
        expect(manager.activeTheme).toBe(theme);
    });

    it('still cancels an activation of a paused theme whose queued start has not run', async () => {
        const startGate = deferred();
        const theme = makeParkedTheme('ocean');
        // BaseTheme.start() waits for a previous start before it touches the lifecycle state.
        theme.start = vi.fn(async function start() {
            await startGate.promise;
            this.isActive = true;
            this.isPaused = false;
            this.lifecycleState = 'running';
            return true;
        });
        const manager = makeManager();
        parkAsPending(manager, theme);

        const activation = manager.activateThemeInstance(theme, 'ocean');
        await vi.waitFor(() => expect(theme.start).toHaveBeenCalledTimes(1));
        expect(theme.lifecycleState).toBe('paused');

        manager.suspendThemes();

        expect(theme.cleanup).toHaveBeenCalledTimes(1);
        expect(manager.pendingThemeInstance).toBeNull();
        expect(manager.themeInstances.has('ocean')).toBe(false);

        startGate.resolve();
        await expect(activation).resolves.toBe('ocean');
        expect(manager.activeTheme).toBeNull();
        expect(manager.activationsInFlight.has(theme)).toBe(false);
    });

    it('does not start a pre-warm while a mode entry is building a theme', async () => {
        const startGate = deferred();
        const entering = makeParkedTheme('ocean');
        entering.start = vi.fn(async function start() {
            await startGate.promise;
            this.isActive = true;
            this.isPaused = false;
            this.lifecycleState = 'running';
            return true;
        });
        const manager = makeManager();
        parkAsPending(manager, entering);
        manager.loadTheme = vi.fn();

        const activation = manager.activateThemeInstance(entering, 'ocean');
        await expect(manager.prewarmTheme('ocean')).resolves.toBe(false);
        expect(manager.loadTheme).not.toHaveBeenCalled();

        startGate.resolve();
        await activation;
        expect(manager.activationsInFlightTotal).toBe(0);
    });

    it('a mode entry during the warm adopts it: no parking, no disposal, no second build', async () => {
        const frames = [];
        vi.stubGlobal('requestAnimationFrame', vi.fn((callback) => {
            frames.push(callback);
            return frames.length;
        }));
        const theme = makeParkedTheme('forest');
        Object.assign(theme, {
            hasStarted: false, isActive: false, isPaused: false, lifecycleState: 'initialized',
        });
        theme.start = vi.fn(async function start() {
            this.hasStarted = true;
            this.isActive = true;
            this.isPaused = false;
            this.lifecycleState = 'running';
            return true;
        });
        const manager = makeManager();
        manager.themesSuspended = true;
        manager.themeInstances.set('forest', theme);
        manager.themeLRU = ['forest'];
        manager.loadTheme = vi.fn(async () => theme);

        const prewarm = manager.prewarmTheme('forest', { maxWarmMs: 5_000, postWarmFrames: 0 });
        await vi.waitFor(() => expect(frames.length).toBeGreaterThan(0));

        // The player enters while the warm watches its frames: an activation of the same instance.
        const entryGate = deferred();
        const warmStart = theme.start;
        theme.start = vi.fn(async function start() {
            await entryGate.promise;
            this.isActive = true;
            this.isPaused = false;
            this.lifecycleState = 'running';
            return true;
        });
        manager.pendingThemeInstance = theme;
        manager.pendingThemeName = 'forest';
        const activation = manager.activateThemeInstance(theme, 'forest');
        frames.shift()();

        await expect(prewarm).resolves.toBe(false);
        expect(theme.pause).not.toHaveBeenCalled();
        expect(theme.cleanup).not.toHaveBeenCalled();
        expect(manager.themeInstances.get('forest')).toBe(theme);

        entryGate.resolve();
        await expect(activation).resolves.toBe('forest');
        expect(manager.activeTheme).toBe(theme);
        expect(theme.lifecycleState).toBe('running');
        expect(theme.isPaused).toBe(false);
        // Adopted: the warm's build is the one the player sees (PIPE-05).
        expect(warmStart).toHaveBeenCalledOnce();
        expect(theme.start).not.toHaveBeenCalled();
        expect(manager.pendingThemeInstance).toBeNull();
    });

    it('an entry during the warm\'s own start waits for it and adopts it: one build in all', async () => {
        const warmGate = deferred();
        const theme = makeParkedTheme('forest');
        Object.assign(theme, {
            hasStarted: false, isActive: false, isPaused: false, lifecycleState: 'initialized',
        });
        // BaseTheme publishes the start in flight as _startInFlight.
        theme.start = vi.fn(function start() {
            const run = (async () => {
                this.isActive = true;
                this.lifecycleState = 'starting';
                await warmGate.promise;
                this.hasStarted = true;
                this.lifecycleState = 'running';
                return true;
            })();
            this._startInFlight = run;
            run.finally(() => { if (this._startInFlight === run) this._startInFlight = null; });
            return run;
        });
        const manager = makeManager();
        manager.themesSuspended = true;
        manager.themeInstances.set('forest', theme);
        manager.themeLRU = ['forest'];
        manager.loadTheme = vi.fn(async () => theme);

        const prewarm = manager.prewarmTheme('forest', { maxWarmMs: 5_000, postWarmFrames: 0 });
        await vi.waitFor(() => expect(theme.start).toHaveBeenCalledOnce());
        manager.pendingThemeInstance = theme;
        manager.pendingThemeName = 'forest';
        const activation = manager.activateThemeInstance(theme, 'forest');

        warmGate.resolve();
        await expect(activation).resolves.toBe('forest');
        await expect(prewarm).resolves.toBe(false);
        expect(theme.start).toHaveBeenCalledOnce();
        expect(manager.activeTheme).toBe(theme);
        expect(theme.cleanup).not.toHaveBeenCalled();
        expect(theme.pause).not.toHaveBeenCalled();
    });

    it('does not adopt a warm whose start failed: the entry builds the theme itself', async () => {
        const theme = makeParkedTheme('forest');
        Object.assign(theme, {
            hasStarted: false, isActive: false, isPaused: false, lifecycleState: 'initialized',
        });
        const manager = makeManager();
        manager.prewarmingInstance = theme; // a warm was building it ...
        let failed = null;
        theme._startInFlight = new Promise((_, reject) => { failed = reject; });
        theme._startInFlight.catch(() => {});
        theme.start = vi.fn(async function start() {
            this.hasStarted = true;
            this.isActive = true;
            this.lifecycleState = 'running';
            return true;
        });
        parkAsPending(manager, theme);
        const activation = manager.activateThemeInstance(theme, 'forest');
        failed(new Error('warm build failed')); // ... and that build failed
        await expect(activation).resolves.toBe('forest');
        expect(theme.start).toHaveBeenCalledOnce();
        expect(manager.activeTheme).toBe(theme);
    });

    it('releases a parked theme on suspension while the policy keeps no suspended runtimes', () => {
        const theme = makeParkedTheme('forest');
        const manager = makeManager();
        manager.allowSuspendedRuntimeReuse = false; // packaged Windows before startup completes
        parkAsPending(manager, theme);

        manager.suspendThemes();

        expect(theme.cleanup).toHaveBeenCalledTimes(1);
        expect(manager.pendingThemeInstance).toBeNull();
        expect(manager.pendingThemeName).toBe('forest');
    });
});
