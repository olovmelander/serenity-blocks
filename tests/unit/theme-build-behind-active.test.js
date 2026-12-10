import {
    afterEach, beforeEach, describe, expect, it, vi,
} from 'vitest';
import { ThemeManager } from '../../src/themes/theme-manager.js';
import {
    getAsyncRenderPipelineDiagnostics,
    preloadAsyncRenderPipelines,
    resetAsyncRenderPipelinesForTests,
} from '../../src/rendering/async-render-pipelines.js';

/**
 * ThemeManager.buildThemeBehindActive: Odyssey's journey knows the next orb's theme while the
 * cleared orb's completion sheet is read, and its entry otherwise built that theme under the gate
 * (0.3-1.4 s in which the gate's passage stood and stuttered for the build). The theme is built
 * hidden behind the one that is playing, paused and held aside: neither active nor the suspended
 * place's. The switch to it made once themes are suspended takes it; anything else lets it go.
 *
 * The theme doubles render through a fake three WebGPUBackend whose createRenderPipeline lives on
 * the prototype (what rendering/async-render-pipelines.js wraps), as in theme-switch-behind.test.js.
 */

const FRAME_MS = 16;

function makeBackendClass({ compileMs = 40, webgpu = true } = {}) {
    return class FakeBackend {
        constructor(renderer) {
            this.isWebGPUBackend = webgpu;
            this.renderer = renderer;
            this.data = new WeakMap();
            this.syncCreates = 0;
            this.asyncCreates = 0;
        }

        get(object) {
            let entry = this.data.get(object);
            if (!entry) {
                entry = {};
                this.data.set(object, entry);
            }
            return entry;
        }

        createRenderPipeline(renderObject, promises) {
            const pipelineData = this.get(renderObject.pipeline);
            if (promises) {
                this.asyncCreates += 1;
                promises.push(new Promise((resolve) => {
                    setTimeout(() => {
                        pipelineData.pipeline = { ready: true };
                        resolve();
                    }, compileMs);
                }));
                return;
            }
            this.syncCreates += 1;
            pipelineData.pipeline = { ready: true };
        }
    };
}

function installFrameDriver() {
    const callbacks = [];
    const renderers = new Set();
    vi.stubGlobal('requestAnimationFrame', (callback) => {
        callbacks.push(callback);
        return callbacks.length;
    });
    vi.stubGlobal('cancelAnimationFrame', () => {});
    setInterval(() => {
        renderers.forEach((render) => render());
        callbacks.splice(0).forEach((callback) => callback(performance.now()));
    }, FRAME_MS);
    return { renderers };
}

function makeTheme(BackendClass, driver, name) {
    const theme = {
        name,
        hasStarted: false,
        isActive: false,
        isPaused: false,
        lifecycleState: 'initialized',
        scene: { children: [] },
        camera: {},
        renderer: null,
        renderObjects: [],
        hiddenAtStart: null,
    };
    theme.renderFrame = () => {
        if (!theme.isActive || theme.isPaused || !theme.renderer) return;
        theme.renderObjects.forEach((renderObject) => {
            if (renderObject.requested) return;
            renderObject.requested = true;
            theme.renderer.backend.createRenderPipeline(renderObject, null);
        });
    };
    theme.start = vi.fn(async () => {
        theme.hiddenAtStart = theme._prewarmHidden === true;
        const renderer = {};
        renderer.backend = new BackendClass(renderer);
        theme.renderer = renderer;
        for (let id = 0; id < 3; id += 1) {
            theme.renderObjects.push({ id, pipeline: { id: `p${id}` }, context: { renderTarget: null } });
            theme.scene.children.push({ id });
        }
        theme.hasStarted = true;
        theme.isActive = true;
        theme.lifecycleState = 'running';
        driver.renderers.add(theme.renderFrame);
        return true;
    });
    theme.pause = vi.fn(() => {
        if (!theme.isActive || theme.isPaused) return false; // as BaseTheme.pause
        theme.isPaused = true;
        theme.lifecycleState = 'paused';
        return true;
    });
    theme.resume = vi.fn(() => {
        theme.isPaused = false;
        theme.lifecycleState = 'running';
        return true;
    });
    theme.stop = vi.fn(() => {
        theme.isActive = false;
        theme.lifecycleState = 'stopped';
    });
    theme.cleanup = vi.fn(() => {
        theme.isActive = false;
        theme.lifecycleState = 'stopped';
        theme.cleanupComplete = true;
        driver.renderers.delete(theme.renderFrame);
    });
    return theme;
}

function classList(initial = []) {
    const names = new Set(initial);
    return { add: (n) => names.add(n), remove: (n) => names.delete(n), contains: (n) => names.has(n) };
}

function container(id, classes) {
    return {
        id,
        classList: classList(classes),
        style: { removeProperty(name) { delete this[name]; } },
    };
}

/** A manager playing `ocean` (the cleared orb's theme), with `forest` and `aurora` to build. */
async function playing({ compileMs, preload = true, activeWebgpu = true } = {}) {
    vi.useFakeTimers();
    const driver = installFrameDriver();
    const Backend = makeBackendClass({ compileMs });
    if (preload) await preloadAsyncRenderPipelines(() => ({ WebGPUBackend: Backend }));
    const containers = ['ocean', 'forest', 'aurora']
        .map((name) => container(`${name}-theme`, ['theme-container']));
    vi.stubGlobal('document', {
        hidden: false,
        getElementById: (id) => containers.find((c) => c.id === id) || null,
        querySelectorAll: () => containers,
        createElement: () => container('created', []),
        body: { appendChild: () => {} },
    });
    vi.spyOn(ThemeManager.prototype, 'initializeRegistry').mockImplementation(() => {});
    const sharedRenderer = { cleanup: vi.fn(), clearThemeResources: vi.fn(), loadTheme: vi.fn() };
    const manager = new ThemeManager(sharedRenderer, { assetManager: {}, audioManager: null });
    const ocean = makeTheme(activeWebgpu ? Backend : makeBackendClass({ webgpu: false }), driver, 'ocean');
    const made = {
        ocean,
        forest: makeTheme(Backend, driver, 'forest'),
        aurora: makeTheme(Backend, driver, 'aurora'),
    };
    await ocean.start();
    manager.themeInstances.set('ocean', ocean);
    manager.themeLRU = ['ocean'];
    manager.activeTheme = ocean;
    manager.activeThemeName = 'ocean';
    manager.themesSuspended = false;
    manager.loadTheme = vi.fn(async (name) => {
        // A disposed instance is never handed out again: the loader constructs a fresh identity.
        if (made[name].cleanupComplete) made[name] = makeTheme(Backend, driver, name);
        const theme = made[name];
        manager.themeInstances.set(name, theme);
        if (!manager.themeLRU.includes(name)) manager.themeLRU.push(name);
        return theme;
    });
    return {
        manager, sharedRenderer, ocean, forest: made.forest, aurora: made.aurora, made,
    };
}

async function frames(ms) {
    for (let t = 0; t < ms; t += FRAME_MS) {
        // eslint-disable-next-line no-await-in-loop
        await vi.advanceTimersByTimeAsync(FRAME_MS);
    }
}

/** Advance the fake clock frame by frame until `promise` settles (bounded). */
async function settled(promise, maxMs = 30_000) {
    let done = false;
    promise.then(() => { done = true; }, () => { done = true; });
    for (let elapsed = 0; !done && elapsed < maxMs; elapsed += FRAME_MS) {
        // eslint-disable-next-line no-await-in-loop
        await vi.advanceTimersByTimeAsync(FRAME_MS);
    }
    expect(done).toBe(true);
    return promise;
}

beforeEach(() => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(async () => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    await preloadAsyncRenderPipelines(() => null);
    resetAsyncRenderPipelinesForTests();
});

describe('ThemeManager.buildThemeBehindActive', () => {
    it('builds the theme hidden behind the playing one, pauses it and holds it aside', async () => {
        const { manager, ocean, forest } = await playing();

        const built = manager.buildThemeBehindActive('forest');
        await frames(2 * FRAME_MS);
        expect(manager.hiddenBuildState('forest')).toBe('building');
        expect(manager.hiddenBuildState('aurora')).toBeNull();
        await expect(settled(built)).resolves.toBe(true);

        expect(forest.hiddenAtStart).toBe(true);
        expect(forest.start).toHaveBeenCalledTimes(1);
        expect(forest.isPaused).toBe(true);
        expect(forest.renderer.backend.asyncCreates).toBe(3);
        expect(forest.renderer.backend.syncCreates).toBe(0); // nothing compiled in front of the player
        expect(manager.heldTheme).toEqual({ theme: forest, themeName: 'forest' });
        expect(manager.hiddenBuildState('forest')).toBe('parked');
        // The theme in front is untouched: still the active one, and nothing took the suspended place.
        expect(manager.activeTheme).toBe(ocean);
        expect(manager.activeThemeName).toBe('ocean');
        expect(manager.pendingThemeInstance).toBeNull();
        expect(manager.hiddenBuildDisplaced).toBeNull();
        expect(ocean.pause).not.toHaveBeenCalled();
        expect(ocean.cleanup).not.toHaveBeenCalled();
        expect(manager.isTransitioning).toBe(false);
    });

    it('goes through the public door with its conduct', async () => {
        const { manager } = await playing();
        const prewarm = vi.spyOn(manager, 'prewarmTheme').mockResolvedValue(true);
        const standDown = () => false;
        const parkNow = () => false;
        await expect(manager.buildThemeBehindActive('forest', { standDown, parkNow })).resolves.toBe(true);
        expect(prewarm).toHaveBeenCalledWith('forest', {
            standDown,
            behindLive: { parkNow, overActive: true },
        });
    });

    it('is taken by the switch to it once themes are suspended, and resumed as it is', async () => {
        const { manager, ocean, forest } = await playing();
        await settled(manager.buildThemeBehindActive('forest'));

        manager.suspendThemes(); // the entry's blackout: the cleared orb's theme steps back
        expect(manager.pendingThemeInstance).toBe(ocean);
        expect(manager.hiddenBuildState('forest')).toBe('parked'); // held through the suspension
        await expect(settled(manager.switchTheme('forest', true))).resolves.toBe('forest');

        expect(forest.start).toHaveBeenCalledTimes(1); // not built a second time
        expect(forest.cleanup).not.toHaveBeenCalled();
        expect(manager.heldTheme).toBeNull();
        expect(manager.pendingThemeInstance).toBe(forest);
        expect(manager.pendingThemeName).toBe('forest');
        expect(ocean.cleanup).toHaveBeenCalledTimes(1); // the cleared orb's theme is let go as before
        expect(manager.hiddenBuildState('forest')).toBe('parked');

        await settled(manager.resumeThemes());
        expect(manager.activeTheme).toBe(forest);
        expect(forest.resume).toHaveBeenCalledTimes(1);
        expect(forest.start).toHaveBeenCalledTimes(1);
        expect(forest.renderer.backend.syncCreates).toBe(0);
    });

    it('is not taken by a switch made while the old theme still plays: that is an in-play switch', async () => {
        const { manager, forest, made } = await playing();
        await settled(manager.buildThemeBehindActive('forest'));

        await expect(settled(manager.switchTheme('forest', true))).resolves.toBe('forest');
        expect(manager.heldTheme).toBeNull();
        expect(forest.cleanup).toHaveBeenCalledTimes(1); // let go; the switch built its own
        expect(made.forest).not.toBe(forest);
        expect(manager.activeTheme).toBe(made.forest);
    });

    it('holds the theme as far as it got when told to, its pipelines still landing async', async () => {
        const { manager, ocean, forest } = await playing({ compileMs: 400 });
        let park = false;

        const built = manager.buildThemeBehindActive('forest', { parkNow: () => park });
        await frames(3 * FRAME_MS);
        expect(forest.renderer.backend.asyncCreates).toBe(3);
        park = true; // Continue: the sheet is no longer read
        await expect(settled(built)).resolves.toBe(true);

        expect(manager.heldTheme?.theme).toBe(forest);
        expect(forest.isPaused).toBe(true);
        expect(forest.cleanup).not.toHaveBeenCalled();
        expect(manager.activeTheme).toBe(ocean);
        // The session is kept until the pipelines in flight have landed, then closed.
        expect(getAsyncRenderPipelineDiagnostics().sessions).toBe(1);
        await frames(3000);
        expect(getAsyncRenderPipelineDiagnostics().sessions).toBe(0);
        expect(forest.renderer.backend.syncCreates).toBe(0);
    });

    it('keeps the old theme in the suspended place when themes are suspended under the build', async () => {
        const { manager, ocean, forest } = await playing({ compileMs: 400 });

        const built = manager.buildThemeBehindActive('forest', { parkNow: () => manager.themesSuspended });
        await frames(3 * FRAME_MS);
        manager.themesSuspended = true;
        manager.suspendThemes();
        await expect(settled(built)).resolves.toBe(true);

        expect(manager.pendingThemeInstance).toBe(ocean);
        expect(manager.pendingThemeName).toBe('ocean');
        expect(manager.heldTheme?.theme).toBe(forest);
        expect(ocean.cleanup).not.toHaveBeenCalled();
    });

    it('abandons the build when told to stand down: nothing is held', async () => {
        const { manager, ocean, forest } = await playing({ compileMs: 400 });
        let stand = false;

        const built = manager.buildThemeBehindActive('forest', { standDown: () => stand });
        await frames(3 * FRAME_MS);
        stand = true; // the mode ended under the build
        await expect(settled(built)).resolves.toBe(false);

        expect(manager.heldTheme).toBeNull();
        expect(forest.cleanup).toHaveBeenCalledTimes(1);
        expect(manager.themeInstances.has('forest')).toBe(false);
        expect(manager.hiddenBuildState('forest')).toBeNull();
        expect(manager.activeTheme).toBe(ocean);
        expect(ocean.cleanup).not.toHaveBeenCalled();
    });

    it('answers at once for a theme already held', async () => {
        const { manager, forest } = await playing();
        await settled(manager.buildThemeBehindActive('forest'));
        await expect(manager.buildThemeBehindActive('forest')).resolves.toBe(true);
        expect(forest.start).toHaveBeenCalledTimes(1);
    });

    it('lets a theme held before go for the next one', async () => {
        const { manager, forest, aurora } = await playing();
        await settled(manager.buildThemeBehindActive('forest'));
        await expect(settled(manager.buildThemeBehindActive('aurora'))).resolves.toBe(true);

        expect(forest.cleanup).toHaveBeenCalledTimes(1);
        expect(manager.themeInstances.has('forest')).toBe(false);
        expect(manager.heldTheme).toEqual({ theme: aurora, themeName: 'aurora' });
    });

    it('builds nothing with no theme playing, for the playing theme itself, or under an activation', async () => {
        const { manager, ocean, forest } = await playing();

        await expect(manager.buildThemeBehindActive('ocean')).resolves.toBe(false);
        manager.activationsInFlightTotal = 1;
        await expect(manager.buildThemeBehindActive('forest')).resolves.toBe(false);
        manager.activationsInFlightTotal = 0;
        manager.suspendThemes();
        manager.themesSuspended = true;
        await expect(manager.buildThemeBehindActive('forest')).resolves.toBe(false);

        expect(forest.start).not.toHaveBeenCalled();
        expect(manager.heldTheme).toBeNull();
        expect(manager.pendingThemeInstance).toBe(ocean);
    });

    it('builds nothing behind a theme on the WebGL2 backend, where a hidden start compiles in view', async () => {
        const { manager, forest } = await playing({ activeWebgpu: false });
        await expect(manager.buildThemeBehindActive('forest')).resolves.toBe(false);
        expect(forest.start).not.toHaveBeenCalled();
        expect(manager.hiddenBuildState('forest')).toBeNull();
    });

    it('builds nothing where pipelines cannot be created async', async () => {
        const { manager, forest } = await playing({ preload: false });
        await expect(manager.buildThemeBehindActive('forest')).resolves.toBe(false);
        expect(forest.start).not.toHaveBeenCalled();
    });
});

describe('a theme held behind the active one', () => {
    it('is let go by releaseHeldTheme, without clearing what the theme in front shares', async () => {
        const {
            manager, sharedRenderer, ocean, forest,
        } = await playing();
        await settled(manager.buildThemeBehindActive('forest'));

        expect(manager.releaseHeldTheme()).toBe(true);
        expect(forest.cleanup).toHaveBeenCalledTimes(1);
        expect(manager.heldTheme).toBeNull();
        expect(manager.themeInstances.has('forest')).toBe(false);
        expect(manager.hiddenBuildState('forest')).toBeNull();
        expect(sharedRenderer.clearThemeResources).not.toHaveBeenCalled();
        expect(sharedRenderer.cleanup).not.toHaveBeenCalled();
        expect(manager.activeTheme).toBe(ocean);
        expect(manager.releaseHeldTheme()).toBe(false); // nothing is held
    });

    it('is let go by a switch to any other theme', async () => {
        const { manager, forest, aurora } = await playing();
        await settled(manager.buildThemeBehindActive('forest'));
        manager.suspendThemes();
        manager.themesSuspended = true;

        await expect(settled(manager.switchTheme('aurora', true))).resolves.toBe('aurora');
        expect(forest.cleanup).toHaveBeenCalledTimes(1);
        expect(manager.heldTheme).toBeNull();
        expect(manager.pendingThemeInstance).toBe(aurora);
    });

    it('is let go by a build behind the map', async () => {
        const { manager, forest, aurora } = await playing();
        await settled(manager.buildThemeBehindActive('forest'));
        manager.suspendThemes();
        manager.themesSuspended = true;

        await expect(settled(manager.buildThemeBehindLive('aurora'))).resolves.toBe(true);
        expect(forest.cleanup).toHaveBeenCalledTimes(1);
        expect(manager.heldTheme).toBeNull();
        expect(manager.pendingThemeInstance).toBe(aurora);
    });

    it('is one extra in the cache: never evicted, and no place taken from the next load', async () => {
        const {
            manager, ocean, forest, aurora,
        } = await playing();
        expect(manager.maxCachedThemes).toBe(2);
        expect(manager.countedCacheSize()).toBe(1);
        await settled(manager.buildThemeBehindActive('forest'));
        expect(manager.themeInstances.size).toBe(2);
        expect(manager.countedCacheSize()).toBe(1); // the playing theme; the held one is extra

        // Another orb picked on the map: its theme has a place beside the playing one.
        expect(manager.ensureThemeCacheCapacity('aurora')).toBe(true);
        manager.themeInstances.set('aurora', aurora);
        manager.themeLRU.push('aurora');
        expect(manager.evictOldThemeIfNeeded(aurora)).toBe(true);
        expect(manager.themeInstances.size).toBe(3);

        // A fourth: the unprotected one goes, never the playing theme or the held one.
        expect(manager.ensureThemeCacheCapacity('geode')).toBe(true);
        expect(aurora.cleanup).toHaveBeenCalledTimes(1);
        expect(forest.cleanup).not.toHaveBeenCalled();
        expect(ocean.cleanup).not.toHaveBeenCalled();
        expect(manager.themeInstances.has('forest')).toBe(true);

        // With no place left beside the protected ones, a load is refused as before.
        manager.maxCachedThemes = 1;
        expect(manager.ensureThemeCacheCapacity('geode')).toBe(false);
        expect(forest.cleanup).not.toHaveBeenCalled();

        manager.releaseHeldTheme();
        expect(manager.countedCacheSize()).toBe(1);
    });

    it('is dropped when its runtime fails, and nothing on screen is replaced', async () => {
        const { manager, ocean, forest } = await playing();
        await settled(manager.buildThemeBehindActive('forest'));
        const switchTheme = vi.spyOn(manager, 'switchTheme');

        manager.handleThemeRuntimeFailure(forest, 'forest', new Error('device lost'));
        expect(forest.cleanup).toHaveBeenCalledTimes(1);
        expect(manager.heldTheme).toBeNull();
        expect(manager.themeInstances.has('forest')).toBe(false);
        expect(manager.activeTheme).toBe(ocean);
        expect(switchTheme).not.toHaveBeenCalled();
    });

    it('is dropped the same way when its runtime fails under the build', async () => {
        const { manager, ocean, forest } = await playing({ compileMs: 400 });
        const built = manager.buildThemeBehindActive('forest');
        await frames(3 * FRAME_MS);

        manager.handleThemeRuntimeFailure(forest, 'forest', new Error('device lost'));
        await expect(settled(built)).resolves.toBe(false);
        expect(forest.cleanup).toHaveBeenCalled();
        expect(manager.heldTheme).toBeNull();
        expect(manager.activeTheme).toBe(ocean);
        expect(ocean.cleanup).not.toHaveBeenCalled();
    });
});
