/* eslint-disable max-classes-per-file */
import {
    afterEach,
    beforeEach,
    describe,
    expect,
    it,
    vi,
} from 'vitest';

const rendererMocks = vi.hoisted(() => ({
    webgpuInit: vi.fn(),
    webgpuDestroy: vi.fn(),
    webglInit: vi.fn(() => true),
    webglDestroy: vi.fn(),
    webglCanvases: [],
    bootRendererInit: vi.fn(),
    bootRendererDispose: vi.fn(),
    bootRender: vi.fn(),
    bootRenderAsync: vi.fn(),
    bootCompute: vi.fn(),
    bootCompileAsync: null,
    warpDispose: vi.fn(),
}));

// One renderer on both backends: `forceWebGL` is the fallback the intro retries with.
vi.mock('../../src/ui/threejs-intro-renderer-webgpu.js', () => ({
    default: class MockIntroRenderer {
        constructor(canvas, options = {}) {
            this.canvas = canvas;
            this.forceWebGL = options.forceWebGL === true;
            if (this.forceWebGL) rendererMocks.webglCanvases.push(canvas);
        }

        init() {
            return this.forceWebGL
                ? rendererMocks.webglInit(this.canvas)
                : rendererMocks.webgpuInit(this.canvas);
        }

        destroy() {
            if (this.forceWebGL) rendererMocks.webglDestroy(this.canvas);
            else rendererMocks.webgpuDestroy(this.canvas);
        }
    },
}));

vi.mock('three/webgpu', () => {
    class WebGPURenderer {
        constructor() {
            this.backend = { isWebGPUBackend: true };
            this.domElement = {
                id: '',
                style: {},
                parentNode: null,
                remove() {
                    this.parentNode?.removeChild?.(this);
                },
            };
        }

        init() {
            return rendererMocks.bootRendererInit();
        }

        dispose() {
            rendererMocks.bootRendererDispose();
        }

        setPixelRatio() {}

        setSize() {}

        setClearColor() {}

        compute(node) {
            rendererMocks.bootCompute(node);
        }

        get compileAsync() {
            return rendererMocks.bootCompileAsync;
        }

        renderAsync(scene, camera) {
            return rendererMocks.bootRenderAsync(scene, camera);
        }

        render(scene, camera) {
            rendererMocks.bootRender(scene, camera);
        }
    }

    class Scene {
        add() {}

        remove() {}
    }

    class PerspectiveCamera {
        constructor() {
            this.position = { set() {} };
            this.projectionMatrix = {};
            this.matrixWorldInverse = {};
        }

        lookAt() {}

        updateMatrixWorld() {}
    }

    class Matrix4 {
        multiplyMatrices() {
            return this;
        }
    }

    return {
        WebGPURenderer,
        Scene,
        PerspectiveCamera,
        Matrix4,
        ACESFilmicToneMapping: 'ACESFilmicToneMapping',
        NoToneMapping: 'NoToneMapping',
        SRGBColorSpace: 'SRGBColorSpace',
    };
});

// The real module under the mocks, so its constants are the ones the game ships.
vi.mock('../../src/ui/boot-aurora-scene.js', async (importOriginal) => ({
    ...(await importOriginal()),
    createBootAurora: () => ({
        computeNode: { id: 'compute-node' },
        mesh: { id: 'mesh' },
        setAspect() {},
        setViewProj() {},
        setProgress() {},
        setTime() {},
        setViewport() {},
        setGemCenterPx() {},
        dispose: rendererMocks.warpDispose,
    }),
    auroraFovAt: () => 45,
}));

function createClassList(element) {
    const classes = new Set();
    return {
        add(...names) {
            names.forEach((name) => classes.add(name));
            element.className = Array.from(classes).join(' ');
        },
        remove(...names) {
            names.forEach((name) => classes.delete(name));
            element.className = Array.from(classes).join(' ');
        },
        contains(name) {
            return classes.has(name);
        },
        _setFromString(value) {
            classes.clear();
            String(value || '').split(/\s+/).filter(Boolean).forEach((name) => classes.add(name));
        },
    };
}

function createElement(tagName = 'div') {
    const element = {
        tagName: tagName.toUpperCase(),
        id: '',
        style: {},
        children: [],
        parentNode: null,
        innerHTML: '',
        textContent: '',
        offsetWidth: 100,
        offsetHeight: 40,
        appendChild(child) {
            child.parentNode = this;
            this.children.push(child);
            return child;
        },
        replaceChild(newChild, oldChild) {
            const index = this.children.indexOf(oldChild);
            if (index >= 0) {
                oldChild.parentNode = null;
                newChild.parentNode = this;
                this.children[index] = newChild;
            }
            return oldChild;
        },
        removeChild(child) {
            const index = this.children.indexOf(child);
            if (index >= 0) {
                child.parentNode = null;
                this.children.splice(index, 1);
            }
            return child;
        },
        remove() {
            this.parentNode?.removeChild?.(this);
        },
        contains(target) {
            if (target === this) return true;
            return this.children.some((child) => child.contains?.(target));
        },
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        getBoundingClientRect: () => ({
            left: 0,
            top: 0,
            width: 100,
            height: 40,
        }),
        getClientRects: () => [{ width: 100, height: 40 }],
        querySelector(selector) {
            return querySelectorIn(this, selector);
        },
        querySelectorAll(selector) {
            const results = [];
            collectMatches(this, selector, results);
            return results;
        },
    };

    const classList = createClassList(element);
    Object.defineProperty(element, 'className', {
        get() {
            return this._className || '';
        },
        set(value) {
            this._className = String(value || '');
            classList._setFromString(this._className);
        },
    });
    element.classList = classList;
    element.className = '';
    return element;
}

function matchesSelector(element, selector) {
    if (!selector || !element) return false;
    if (selector.startsWith('#')) return element.id === selector.slice(1);
    if (selector.startsWith('.')) {
        return selector.split('.').filter(Boolean).every((name) => element.classList.contains(name));
    }
    return element.tagName?.toLowerCase() === selector.toLowerCase();
}

function collectMatches(element, selector, results) {
    element.children.forEach((child) => {
        if (matchesSelector(child, selector)) {
            results.push(child);
        }
        collectMatches(child, selector, results);
    });
}

function querySelectorIn(element, selector) {
    for (const child of element.children) {
        if (matchesSelector(child, selector)) {
            return child;
        }
        const nested = querySelectorIn(child, selector);
        if (nested) return nested;
    }
    return null;
}

function installDom() {
    const body = createElement('body');
    const document = {
        body,
        createElement,
        querySelector(selector) {
            return body.querySelector(selector);
        },
        querySelectorAll(selector) {
            return body.querySelectorAll(selector);
        },
    };
    vi.stubGlobal('document', document);
    return document;
}

function deferred() {
    let resolve;
    let reject;
    const promise = new Promise((res, rej) => {
        resolve = res;
        reject = rej;
    });
    return { promise, resolve, reject };
}

function mockPerformanceNow(initialNow = 0) {
    let currentNow = initialNow;
    const spy = vi.spyOn(performance, 'now').mockImplementation(() => currentNow);
    return {
        set(value) {
            currentNow = value;
        },
        advance(ms) {
            currentNow += ms;
            return currentNow;
        },
        get value() {
            return currentNow;
        },
        restore() {
            spy.mockRestore();
        },
    };
}

function installRafQueue() {
    const queue = [];
    vi.stubGlobal('requestAnimationFrame', vi.fn((callback) => {
        queue.push(callback);
        return queue.length;
    }));
    vi.stubGlobal('cancelAnimationFrame', vi.fn());
    return {
        get length() {
            return queue.length;
        },
        runNext() {
            const callback = queue.shift();
            if (callback) callback();
        },
    };
}

beforeEach(() => {
    rendererMocks.webgpuInit.mockReset();
    rendererMocks.webgpuDestroy.mockReset();
    rendererMocks.webglInit.mockReset().mockReturnValue(true);
    rendererMocks.webglDestroy.mockReset();
    rendererMocks.webglCanvases.length = 0;
    rendererMocks.bootRendererInit.mockReset().mockResolvedValue(true);
    rendererMocks.bootRendererDispose.mockReset();
    rendererMocks.bootRender.mockReset();
    rendererMocks.bootRenderAsync.mockReset().mockResolvedValue(undefined);
    rendererMocks.bootCompute.mockReset();
    rendererMocks.bootCompileAsync = null;
    rendererMocks.warpDispose.mockReset();
});

afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
});

describe('intro startup reliability', () => {
    it('resolves the title while keeping begin-input locked until the opening clears', async () => {
        installDom();
        const { IntroAnimation } = await import('../../src/ui/intro-animation.js');
        const intro = new IntroAnimation();
        intro.titleDeferred = true;
        intro.titleRevealed = false;
        intro.interactionEnabled = false;
        intro.isActive = true;
        intro.dismissText = vi.fn();
        intro.initRenderer = vi.fn().mockResolvedValue('failed');
        intro.revealTitle('aurora-sweep', { deferInteraction: true });
        await intro.createIntroHTML();
        const prompt = intro.container.querySelector('.intro-prompt');
        expect(intro.titleRevealed).toBe(true);
        expect(intro.interactionEnabled).toBe(false);
        expect(prompt.disabled).toBe(true);
        intro.handleInteraction();
        expect(intro.dismissText).not.toHaveBeenCalled();
        intro.revealTitle('post-transition');
        expect(intro.interactionEnabled).toBe(true);
        expect(prompt.disabled).toBe(false);
        expect(prompt.classList.contains('intro-prompt-hold')).toBe(false);
        // A late post-transition callback must not re-enable a title already dismissed.
        intro.isActive = false;
        intro.interactionEnabled = false;
        intro.revealTitle('late-post-transition');
        expect(intro.interactionEnabled).toBe(false);
    });

    it('creates title and prompt visible when reveal happens before DOM creation', async () => {
        installDom();
        const { IntroAnimation } = await import('../../src/ui/intro-animation.js');
        const intro = new IntroAnimation();
        intro.titleDeferred = true;
        intro.titleRevealed = false;
        intro.interactionEnabled = false;
        intro.initRenderer = vi.fn().mockResolvedValue('failed');

        intro.revealTitle('test-early');
        await intro.createIntroHTML();

        expect(intro.titleRevealed).toBe(true);
        expect(intro.interactionEnabled).toBe(true);
        const title = intro.container.querySelector('.intro-title-container');
        expect(title.classList.contains('intro-title-hold')).toBe(false);
        expect(intro.container.querySelector('.intro-prompt').classList.contains('intro-prompt-hold')).toBe(false);
    });

    it('resolves renderer readiness and keeps DOM fallback when renderer init throws', async () => {
        installDom();
        const { IntroAnimation } = await import('../../src/ui/intro-animation.js');
        const intro = new IntroAnimation();
        let readyResolved = false;
        intro._rendererReadyResolve = () => { readyResolved = true; };
        intro.initRenderer = vi.fn().mockRejectedValue(new Error('renderer exploded'));

        await expect(intro.createIntroHTML()).resolves.toBeUndefined();

        expect(readyResolved).toBe(true);
        expect(intro.threeRenderer).toBeNull();
        expect(intro.container.querySelector('.intro-title-container')).toBeTruthy();
        expect(intro.container.querySelector('.intro-prompt')).toBeTruthy();
    });

    it('keeps a postponed title safety authoritative over show()\'s default arming', async () => {
        vi.useFakeTimers();
        installDom();
        const { IntroAnimation } = await import('../../src/ui/intro-animation.js');
        const intro = new IntroAnimation();
        const introHtml = deferred();
        intro.ensureIntroMusic = vi.fn();
        intro.clearPhaseTimers = vi.fn();
        intro.createIntroHTML = vi.fn().mockReturnValue(introHtml.promise);
        intro.setupEventListeners = vi.fn();
        intro.setRendererPhase = vi.fn();
        intro.schedulePhase = vi.fn();
        intro.startRenderLoop = vi.fn();
        intro.startAnimations = vi.fn();

        // Boot calls show() WITHOUT awaiting, then postpones the title safety while
        // createIntroHTML is still pending (cold renderer init on a first-ever run).
        intro.show(null, { deferTitle: true });
        intro.postponeTitleSafety(120000);

        // Renderer init finally settles; show() resumes past its await. The old bug:
        // show() re-armed the 4500ms default HERE, clobbering the 120s postpone, so the
        // title + PRESS-ANY-KEY unlocked behind the opaque ident/warp.
        introHtml.resolve();
        await Promise.resolve();
        await Promise.resolve();

        await vi.advanceTimersByTimeAsync(10000);
        expect(intro.titleRevealed).toBe(false);

        await vi.advanceTimersByTimeAsync(120000);
        expect(intro.titleRevealed).toBe(true);
    });

    it.each(['renderer', 'prompt', 'neither', 'timeout'])(
        'keeps the boot watchdog until input is possible (waiting for %s)',
        async (pending) => {
            vi.useFakeTimers();
            installDom();
            vi.stubGlobal('window', Object.assign(new EventTarget(), { location: { search: '' } }));
            const { IntroAnimation } = await import('../../src/ui/intro-animation.js');
            const { createStartupPipelineStateMachine } = await import('../../src/ui/startup-pipeline-state-machine.js');
            const pipeline = createStartupPipelineStateMachine({ watchdogMs: 100 });
            pipeline.start();
            pipeline.markAppReady();
            pipeline.markIntroRunning();
            pipeline.markMenuReady();

            const intro = new IntroAnimation();
            const renderer = deferred();
            intro.initRenderer = () => renderer.promise;
            intro.startRenderLoop = vi.fn();
            intro.startAnimations = vi.fn();
            intro.show(null, { deferTitle: true });
            if (pending === 'prompt' || pending === 'neither') {
                renderer.resolve();
                await vi.advanceTimersByTimeAsync(0);
            }
            if (pending === 'prompt') intro.interactionLockedUntil = performance.now() + 50;
            intro.revealTitle('post-transition');
            const markReady = vi.fn(() => {
                expect(intro.boundHandlers.keydown).toBeTypeOf('function');
                expect(intro.interactionEnabled).toBe(true);
                pipeline.markIntroInteractive();
            });
            intro.whenInteractive(markReady);
            expect(pipeline.snapshot().introInteractive).toBe(pending === 'neither');
            if (pending === 'timeout') {
                await vi.advanceTimersByTimeAsync(101);
                expect(pipeline.snapshot()).toMatchObject({ watchdogFired: true, menuVisible: true });
                intro.skip();
                renderer.resolve();
                await vi.advanceTimersByTimeAsync(0);
                expect(markReady).not.toHaveBeenCalled();
            } else {
                renderer.resolve();
                await vi.advanceTimersByTimeAsync(150);
                expect(pipeline.snapshot()).toMatchObject({ watchdogFired: false, introInteractive: true });
                expect(markReady).toHaveBeenCalledTimes(1);
                intro.skip();
            }
            pipeline.dispose();
        },
    );

    it('replaces the timed-out WebGPU canvas before WebGL fallback uses it', async () => {
        vi.useFakeTimers();
        installDom();
        vi.stubGlobal('navigator', { gpu: {} });
        const webgpu = deferred();
        rendererMocks.webgpuInit.mockReturnValue(webgpu.promise);
        const { IntroAnimation } = await import('../../src/ui/intro-animation.js');
        const intro = new IntroAnimation();
        const container = createElement('div');
        const canvas = createElement('canvas');
        canvas.id = 'intro-webgl-canvas';
        canvas.style.cssText = 'position:absolute;inset:0;';
        container.appendChild(canvas);
        intro.threeCanvas = canvas;

        const resultPromise = intro.initRenderer(canvas);
        await Promise.resolve();
        await vi.advanceTimersByTimeAsync(10000);
        const result = await resultPromise;

        expect(result).toBe('webgl');
        expect(intro.threeCanvas).not.toBe(canvas);
        expect(rendererMocks.webglCanvases[0]).toBe(intro.threeCanvas);
        expect(container.contains(canvas)).toBe(false);

        // Mark it destroyed before init can resume and construct a second world.
        expect(rendererMocks.webgpuDestroy).toHaveBeenCalledWith(canvas);
        webgpu.resolve(true);
        await Promise.resolve();
        expect(rendererMocks.webgpuDestroy).toHaveBeenCalledWith(canvas);
        expect(rendererMocks.webgpuDestroy).toHaveBeenCalledOnce();
        expect(rendererMocks.webglDestroy).not.toHaveBeenCalled();
    });

    it.each(['false', 'rejection'])('recovers a context-bound canvas after WebGPU init %s', async (failure) => {
        installDom();
        vi.stubGlobal('navigator', { gpu: {} });
        rendererMocks.webgpuInit.mockImplementation((canvas) => {
            canvas.contextType = 'webgpu';
            return failure === 'false'
                ? Promise.resolve(false)
                : Promise.reject(new Error('Mobile GPU device unavailable'));
        });
        // A browser canvas cannot switch context types, even after dispose().
        rendererMocks.webglInit.mockImplementation((canvas) => canvas.contextType !== 'webgpu');
        const { IntroAnimation } = await import('../../src/ui/intro-animation.js');
        const intro = new IntroAnimation();
        const container = createElement('div');
        const canvas = createElement('canvas');
        canvas.id = 'intro-webgl-canvas';
        canvas.style.cssText = 'position:absolute;inset:0;';
        container.appendChild(canvas);
        intro.threeCanvas = canvas;

        await expect(intro.initRenderer(canvas)).resolves.toBe('webgl');

        expect(rendererMocks.webgpuDestroy).toHaveBeenCalledWith(canvas);
        expect(intro.threeCanvas).not.toBe(canvas);
        expect(intro.threeCanvas.id).toBe(canvas.id);
        expect(intro.threeCanvas.style.cssText).toBe(canvas.style.cssText);
        expect(rendererMocks.webglCanvases).toEqual([intro.threeCanvas]);
        expect(container.contains(canvas)).toBe(false);
        expect(intro.isWebGPU).toBe(false);
        expect(intro.threeRenderer).toBeTruthy();
    });

    it('uses the original canvas for WebGL when browser GPU access is denied', async () => {
        installDom();
        vi.stubGlobal('navigator', { get gpu() { throw new DOMException('Denied', 'SecurityError'); } });
        const { IntroAnimation } = await import('../../src/ui/intro-animation.js');
        const intro = new IntroAnimation();
        const canvas = createElement('canvas');
        await expect(intro.initRenderer(canvas)).resolves.toBe('webgl');
        expect(rendererMocks.webgpuInit).not.toHaveBeenCalled();
        expect(rendererMocks.webglCanvases).toEqual([canvas]);
    });

    it('honors forceWebGL for the intro as well as the theme and boot reveal', async () => {
        installDom();
        vi.stubGlobal('window', { location: { search: '?forceWebGL=1' } });
        vi.stubGlobal('navigator', { gpu: {} });
        const { IntroAnimation } = await import('../../src/ui/intro-animation.js');
        const intro = new IntroAnimation();
        const canvas = createElement('canvas');
        intro.threeCanvas = canvas;

        await expect(intro.initRenderer(canvas)).resolves.toBe('webgl');

        expect(rendererMocks.webgpuInit).not.toHaveBeenCalled();
        expect(rendererMocks.webglCanvases).toEqual([canvas]);
    });
});

describe('startup pipeline state machine', () => {
    it.each([true, false])('waits indefinitely for input only once both surfaces are ready (menu first=%s)', async (menuFirst) => {
        vi.useFakeTimers();
        const { createStartupPipelineStateMachine } = await import('../../src/ui/startup-pipeline-state-machine.js');
        const pipeline = createStartupPipelineStateMachine({ watchdogMs: 100 });
        pipeline.start();
        pipeline.markAppReady();
        pipeline.markIntroRunning();
        if (menuFirst) pipeline.markMenuReady();
        pipeline.markIntroInteractive();
        if (!menuFirst) pipeline.markMenuReady();
        await vi.advanceTimersByTimeAsync(1000);
        expect(pipeline.snapshot()).toMatchObject({
            introStatus: 'running', introInteractive: true, menuVisible: false, watchdogFired: false,
        });
        pipeline.markIntroDismissing();
        expect(pipeline.snapshot().introInteractive).toBe(false);
        await vi.advanceTimersByTimeAsync(100);
        expect(pipeline.snapshot()).toMatchObject({
            introStatus: 'skipped', menuVisible: true, watchdogFired: true,
        });
        pipeline.dispose();
    });

    it('keeps the loading watchdog armed when the title is interactive but the menu is not ready', async () => {
        vi.useFakeTimers();
        const { createStartupPipelineStateMachine } = await import('../../src/ui/startup-pipeline-state-machine.js');
        const pipeline = createStartupPipelineStateMachine({ watchdogMs: 100 });
        pipeline.start();
        pipeline.markIntroRunning();
        pipeline.markIntroInteractive();
        await vi.advanceTimersByTimeAsync(100);
        expect(pipeline.snapshot()).toMatchObject({
            menuReady: false, menuVisible: true, degraded: true, watchdogFired: true,
        });
        pipeline.dispose();
    });

    it('separates menu readiness from intro duration and exposes the menu only after both', async () => {
        const {
            STARTUP_IDENT_MIN_VISIBLE_MS,
            STARTUP_PIPELINE_EVENTS,
            STARTUP_WATCHDOG_MS,
            createStartupPipelineStateMachine,
        } = await import('../../src/ui/startup-pipeline-state-machine.js');
        let now = 100;
        const transitions = [];
        const clearTimeoutFn = vi.fn();
        const pipeline = createStartupPipelineStateMachine({
            nowFn: () => now,
            setTimeoutFn: vi.fn(() => 77),
            clearTimeoutFn,
            onTransition: ({ event }) => transitions.push(event),
        });

        expect(STARTUP_IDENT_MIN_VISIBLE_MS).toBe(4000);
        expect(STARTUP_WATCHDOG_MS).toBe(45000);
        pipeline.start();
        now = 350;
        pipeline.markAppReady();
        now = 500;
        pipeline.markMenuReady();
        now = 600;
        pipeline.markIntroRunning();

        expect(pipeline.snapshot()).toMatchObject({
            menuReady: true,
            menuVisible: false,
            introStatus: 'running',
            metrics: { timeToMenuReadyMs: 400 },
        });

        now = 5600;
        pipeline.markIntroDone();
        const finalState = await pipeline.waitForMenuVisible();

        expect(finalState).toMatchObject({
            menuVisible: true,
            introStatus: 'done',
            metrics: {
                timeToMenuReadyMs: 400,
                introDurationMs: 5000,
                timeToMenuVisibleMs: 5500,
            },
        });
        expect(transitions).toEqual([
            STARTUP_PIPELINE_EVENTS.BOOT_STARTED,
            STARTUP_PIPELINE_EVENTS.APP_READY,
            STARTUP_PIPELINE_EVENTS.MENU_READY,
            STARTUP_PIPELINE_EVENTS.INTRO_RUNNING,
            STARTUP_PIPELINE_EVENTS.INTRO_DONE,
            STARTUP_PIPELINE_EVENTS.MENU_VISIBLE,
        ]);
        expect(clearTimeoutFn).toHaveBeenCalledWith(77);
    });

    it('rejects menu readiness before app readiness', async () => {
        const { createStartupPipelineStateMachine } = await import(
            '../../src/ui/startup-pipeline-state-machine.js'
        );
        const pipeline = createStartupPipelineStateMachine();
        pipeline.start();

        expect(() => pipeline.markMenuReady()).toThrow('MENU_READY requires APP_READY');
        pipeline.dispose();
    });

    it('watchdog-aborts a hung startup task and reaches the menu through skip', async () => {
        vi.useFakeTimers();
        const {
            createStartupPipelineStateMachine,
            waitForStartupStep,
        } = await import('../../src/ui/startup-pipeline-state-machine.js');
        const callbackOrder = [];
        const pipeline = createStartupPipelineStateMachine({
            watchdogMs: 45000,
            onIntroSkipped: () => callbackOrder.push('dispose-visuals'),
            onMenuVisible: () => callbackOrder.push('menu-visible'),
        });
        pipeline.start();
        pipeline.markAppReady();
        pipeline.markMenuReady();
        pipeline.markIntroRunning();

        const hungStep = waitForStartupStep(new Promise(() => {}), pipeline.signal);
        const rejection = expect(hungStep).rejects.toMatchObject({
            name: 'StartupPipelineAbortError',
            reason: 'watchdog',
        });
        await vi.advanceTimersByTimeAsync(45000);
        await rejection;

        expect(pipeline.snapshot()).toMatchObject({
            menuVisible: true,
            introStatus: 'skipped',
            introSkipReason: 'watchdog',
            watchdogFired: true,
        });
        expect(callbackOrder).toEqual(['dispose-visuals', 'menu-visible']);
    });

    it('forces a degraded menu-visible when the watchdog fires before app readiness (no hang)', async () => {
        vi.useFakeTimers();
        const { createStartupPipelineStateMachine } = await import(
            '../../src/ui/startup-pipeline-state-machine.js'
        );
        const menuVisibleDegraded = [];
        const pipeline = createStartupPipelineStateMachine({
            watchdogMs: 100,
            onMenuVisible: (snap) => menuVisibleDegraded.push(snap.degraded),
        });
        pipeline.start();
        pipeline.markIntroRunning();

        await vi.advanceTimersByTimeAsync(100);
        // The watchdog is terminal: even without app readiness it forces a degraded
        // menu-visible so the studio ident can never hang forever with no fallback.
        expect(pipeline.snapshot()).toMatchObject({
            menuReady: false,
            menuVisible: true,
            degraded: true,
            introStatus: 'skipped',
            introSkipReason: 'watchdog',
            watchdogFired: true,
        });
        await expect(pipeline.waitForMenuVisible()).resolves.toMatchObject({
            menuVisible: true,
            degraded: true,
            introSkipReason: 'watchdog',
        });
        expect(menuVisibleDegraded).toEqual([true]);

        // Late app/menu readiness is a harmless no-op — the menu is already visible.
        pipeline.markAppReady();
        pipeline.markMenuReady();
        expect(pipeline.snapshot().menuVisible).toBe(true);
        expect(menuVisibleDegraded).toEqual([true]);
    });

    it('settles a pending menu-visible awaiter on dispose so callers cannot hang', async () => {
        const { createStartupPipelineStateMachine } = await import(
            '../../src/ui/startup-pipeline-state-machine.js'
        );
        const pipeline = createStartupPipelineStateMachine();
        pipeline.start();
        const pending = pipeline.waitForMenuVisible();
        pipeline.dispose();
        await expect(pending).resolves.toMatchObject({ disposed: true, menuVisible: false });
    });

    it('treats an explicit pre-title input as an idempotent intro skip', async () => {
        const { createStartupPipelineStateMachine } = await import(
            '../../src/ui/startup-pipeline-state-machine.js'
        );
        const pipeline = createStartupPipelineStateMachine();
        pipeline.start();
        pipeline.markAppReady();
        pipeline.markMenuReady();
        pipeline.markIntroRunning();

        pipeline.skipIntro('user-input', { inputType: 'keydown' });
        pipeline.skipIntro('user-input', { inputType: 'keydown' });

        await expect(pipeline.waitForMenuVisible()).resolves.toMatchObject({
            menuVisible: true,
            introStatus: 'skipped',
            introSkipReason: 'user-input',
        });
        expect(pipeline.snapshot().history.filter(
            ({ event }) => event === 'INTRO_SKIPPED',
        )).toHaveLength(1);
    });
});

describe('boot warp startup decision', () => {
    it('declines the GPU transition after the intro has fallen back to WebGL', async () => {
        const { waitForIntroRendererDecision } = await import('../../src/ui/boot-warp-startup.js');

        await expect(waitForIntroRendererDecision({
            rendererReady: Promise.resolve(),
            getWebGPUDevice: () => null,
        })).resolves.toEqual({
            canAttemptWarp: false,
            reason: 'intro-webgpu-unavailable',
        });
    });

    it('allows the GPU transition once the intro has a device to share', async () => {
        const { waitForIntroRendererDecision } = await import('../../src/ui/boot-warp-startup.js');

        await expect(waitForIntroRendererDecision({
            rendererReady: Promise.resolve(),
            getWebGPUDevice: () => ({ queue: {} }),
        })).resolves.toEqual({
            canAttemptWarp: true,
            reason: 'intro-renderer-settled',
        });
    });

    it('defaults the aurora opening to 3200ms and clamps short URL overrides', async () => {
        const {
            BOOT_WARP_DEFAULT_DURATION_MS,
            BOOT_WARP_FADE_PROGRESS,
            BOOT_WARP_MIN_VISIBLE_MS,
            BOOT_WARP_REVEAL_PROGRESS,
            BOOT_WARP_TITLE_PROGRESS,
            resolveBootWarpTiming,
        } = await import('../../src/ui/boot-warp-startup.js');

        const defaultTiming = resolveBootWarpTiming(new URLSearchParams());
        expect(BOOT_WARP_DEFAULT_DURATION_MS).toBe(3200);
        expect(BOOT_WARP_MIN_VISIBLE_MS).toBe(2000);
        expect(defaultTiming.durationMs).toBe(BOOT_WARP_DEFAULT_DURATION_MS);
        expect(defaultTiming.minVisibleMs).toBe(BOOT_WARP_MIN_VISIBLE_MS);

        const shortTiming = resolveBootWarpTiming(new URLSearchParams('warpDur=100'));
        const visibleWindowMs = shortTiming.durationMs * (BOOT_WARP_FADE_PROGRESS - BOOT_WARP_REVEAL_PROGRESS);
        expect(shortTiming.requestedDurationMs).toBe(100);
        // ceil(2000 / (0.94 - 0.02)): preserve time for the logo to settle before the sweep.
        expect(shortTiming.durationMs).toBe(2174);
        expect(shortTiming.durationMs).toBeGreaterThanOrEqual(shortTiming.minDurationMs);
        expect(visibleWindowMs).toBeGreaterThanOrEqual(BOOT_WARP_MIN_VISIBLE_MS);
        expect(BOOT_WARP_TITLE_PROGRESS).toBeLessThan(BOOT_WARP_FADE_PROGRESS);
    });

    it('declines the warp when intro renderer readiness exceeds the boot budget', async () => {
        const { waitForIntroRendererDecision } = await import('../../src/ui/boot-warp-startup.js');
        const clearTimeoutFn = vi.fn();
        let scheduled;

        const decisionPromise = waitForIntroRendererDecision({
            rendererReady: new Promise(() => {}),
        }, {
            timeoutMs: 8000,
            setTimeoutFn: (callback, ms) => {
                scheduled = { callback, ms };
                return 42;
            },
            clearTimeoutFn,
        });

        expect(scheduled.ms).toBe(8000);
        scheduled.callback();

        await expect(decisionPromise).resolves.toEqual({
            canAttemptWarp: false,
            reason: 'intro-renderer-timeout',
        });
        expect(clearTimeoutFn).toHaveBeenCalledWith(42);
    });

    it('waits for warmed theme background work before allowing warp prewarm', async () => {
        vi.useFakeTimers();
        const {
            getStartupThemeBusyState,
            waitForStartupThemeIdle,
        } = await import('../../src/ui/boot-warp-startup.js');
        const theme = {
            name: 'neon-district',
            buildingLoadPromise: Promise.resolve(),
            buildingLoadInProgress: true,
            buildingLoadComplete: false,
            backgroundLoadPromise: Promise.resolve(),
            backgroundLoadInProgress: true,
            backgroundLoadComplete: false,
            deferredMaterialLoadPromise: Promise.resolve(),
            deferredMaterialLoadInProgress: true,
            deferredMaterialLoadComplete: false,
        };

        expect(getStartupThemeBusyState(theme)).toMatchObject({
            busy: true,
            theme: 'neon-district',
            buildingLoadInProgress: true,
            buildingLoadComplete: false,
            backgroundLoadInProgress: true,
            backgroundLoadComplete: false,
            deferredMaterialLoadInProgress: true,
            deferredMaterialLoadComplete: false,
        });

        const progressEvents = [];
        const waitPromise = waitForStartupThemeIdle(() => theme, {
            pollMs: 10,
            stableMs: 20,
            onProgress: (event) => {
                progressEvents.push(event);
            },
        });

        await vi.advanceTimersByTimeAsync(30);
        theme.buildingLoadInProgress = false;
        theme.buildingLoadComplete = true;
        await vi.advanceTimersByTimeAsync(30);
        theme.backgroundLoadInProgress = false;
        theme.backgroundLoadComplete = true;
        await vi.advanceTimersByTimeAsync(40);
        let resolved = false;
        waitPromise.then(() => { resolved = true; });
        await Promise.resolve();
        expect(resolved).toBe(false);

        theme.deferredMaterialLoadInProgress = false;
        theme.deferredMaterialLoadComplete = true;
        await vi.advanceTimersByTimeAsync(70);

        await expect(waitPromise).resolves.toMatchObject({
            busy: false,
            theme: 'neon-district',
        });
        expect(progressEvents).toContain('busy-change');
        expect(progressEvents).toContain('idle-ready');
    });

    it('gives up the theme-idle wait at the hard cap instead of hanging on a stuck flag', async () => {
        vi.useFakeTimers();
        const { waitForStartupThemeIdle } = await import('../../src/ui/boot-warp-startup.js');
        // A theme whose busy flag NEVER clears (e.g. a bug leaves buildingLoadInProgress
        // true forever). The wait must return with timedOut instead of looping forever.
        const stuckTheme = {
            name: 'stuck-theme',
            buildingLoadInProgress: true,
        };

        const progressEvents = [];
        const waitPromise = waitForStartupThemeIdle(() => stuckTheme, {
            pollMs: 10,
            stableMs: 20,
            maxWaitMs: 1000,
            onProgress: (event) => { progressEvents.push(event); },
        });

        await vi.advanceTimersByTimeAsync(1100);

        await expect(waitPromise).resolves.toMatchObject({
            busy: true,
            timedOut: true,
            theme: 'stuck-theme',
        });
        expect(progressEvents).toContain('idle-timeout');
    });

    it('stops a theme-idle poll when the startup pipeline aborts', async () => {
        vi.useFakeTimers();
        const { waitForStartupThemeIdle } = await import('../../src/ui/boot-warp-startup.js');
        const controller = new AbortController();
        const progressEvents = [];
        const waitPromise = waitForStartupThemeIdle(() => ({
            name: 'hung-theme',
            buildingLoadInProgress: true,
        }), {
            pollMs: 10,
            signal: controller.signal,
            onProgress: (event) => progressEvents.push(event),
        });

        controller.abort();
        await vi.advanceTimersByTimeAsync(20);

        await expect(waitPromise).resolves.toMatchObject({
            aborted: true,
            busy: true,
            theme: 'hung-theme',
        });
        expect(progressEvents).toContain('aborted');
    });

    it('exports a finite prewarm retry cap so deterministic failures cannot retry forever', async () => {
        const { BOOT_WARP_MAX_PREWARM_ATTEMPTS } = await import('../../src/ui/boot-warp-startup.js');
        expect(Number.isInteger(BOOT_WARP_MAX_PREWARM_ATTEMPTS)).toBe(true);
        expect(BOOT_WARP_MAX_PREWARM_ATTEMPTS).toBeGreaterThanOrEqual(1);
        expect(BOOT_WARP_MAX_PREWARM_ATTEMPTS).toBeLessThanOrEqual(5);
    });

    it('starts the wordmark with the cover and preserves the minimum before fading', async () => {
        const clock = mockPerformanceNow(100);
        const {
            BOOT_WARP_FADE_PROGRESS,
            BOOT_WARP_MIN_VISIBLE_MS,
            BOOT_WARP_REVEAL_PROGRESS,
            BOOT_WARP_TITLE_PROGRESS,
            playBootWarpHandoff,
        } = await import('../../src/ui/boot-warp-startup.js');
        const events = [];
        const healthy = { firstFrameRendered: true, cadenceHealthy: true };
        const warpTransition = {
            play: vi.fn(async ({ onProgress }) => {
                events.push(`play:${clock.value}`);
                onProgress(BOOT_WARP_REVEAL_PROGRESS, healthy);
                // Past the title gate on progress, but the flight has not been on screen
                // long enough yet — neither the fade nor the title may fire here.
                clock.advance(BOOT_WARP_MIN_VISIBLE_MS - 1);
                onProgress(BOOT_WARP_TITLE_PROGRESS, healthy);
                clock.advance(1);
                onProgress(BOOT_WARP_FADE_PROGRESS, healthy);
                onProgress(1, healthy);
                return {
                    status: 'complete',
                    firstFrameRendered: true,
                    durationMs: 6500,
                    progress: 1,
                };
            }),
            fadeOut: vi.fn(() => {
                events.push(`fade:${clock.value}`);
                return Promise.resolve();
            }),
        };
        const introAnimation = {
            revealTitle: vi.fn((source) => events.push(`title:${source}:${clock.value}`)),
        };
        const dismissStartupShell = vi.fn((reason) => events.push(`dismiss:${reason}:${clock.value}`));

        const result = await playBootWarpHandoff({
            warpTransition,
            urlParams: new URLSearchParams('warpDur=100'),
            introAnimation,
            dismissStartupShell,
            soundManager: { playOneShotFile: vi.fn() },
            setTimeoutFn: (callback, ms) => {
                events.push(`wait:${ms}`);
                clock.advance(ms);
                callback();
                return 1;
            },
        });

        expect(result.shellDismissed).toBe(true);
        expect(result.visibleMs).toBeGreaterThanOrEqual(BOOT_WARP_MIN_VISIBLE_MS);
        expect(events).toEqual([
            'play:100',
            'title:warp-progress:100',
            'dismiss:warp-handoff:100',
            `fade:${100 + BOOT_WARP_MIN_VISIBLE_MS}`,
        ]);
        // The contract is paid for by the FLIGHT, never by holding a dead final frame.
        expect(events.some((event) => event.startsWith('wait:'))).toBe(false);
        clock.restore();
    });

    it('caps the post-flight hold so a late reveal cannot freeze on a dead frame', async () => {
        const clock = mockPerformanceNow(100);
        const {
            BOOT_WARP_MAX_FROZEN_TAIL_MS,
            BOOT_WARP_MIN_VISIBLE_MS,
            playBootWarpHandoff,
        } = await import('../../src/ui/boot-warp-startup.js');
        const waits = [];
        const warpTransition = {
            // Degenerate flight: it reveals and ends in the same beat, so the min-visible
            // contract cannot be met by anything that is still animating.
            play: vi.fn(async ({ onProgress }) => {
                onProgress(1, { firstFrameRendered: true, cadenceHealthy: true });
                return {
                    status: 'complete', firstFrameRendered: true, durationMs: 6500, progress: 1,
                };
            }),
            fadeOut: vi.fn(() => Promise.resolve()),
        };

        const result = await playBootWarpHandoff({
            warpTransition,
            urlParams: new URLSearchParams('warpDur=100'),
            introAnimation: { revealTitle: vi.fn() },
            dismissStartupShell: vi.fn(),
            soundManager: { playOneShotFile: vi.fn() },
            setTimeoutFn: (callback, ms) => {
                waits.push(ms);
                clock.advance(ms);
                callback();
                return 1;
            },
        });

        expect(result.shellDismissed).toBe(true);
        expect(waits).toEqual([BOOT_WARP_MAX_FROZEN_TAIL_MS]);
        expect(BOOT_WARP_MAX_FROZEN_TAIL_MS).toBeLessThan(BOOT_WARP_MIN_VISIBLE_MS);
        clock.restore();
    });

    it('withholds the ident handoff until the warp is actually producing frames', async () => {
        const {
            BOOT_WARP_REVEAL_PROGRESS,
            playBootWarpHandoff,
        } = await import('../../src/ui/boot-warp-startup.js');
        const dismissals = [];
        const warpTransition = {
            play: vi.fn(async ({ onProgress }) => {
                // Rendered, past the reveal gate — but the compositor is starving, so
                // handing over now would cross-dissolve onto a frozen warp.
                onProgress(BOOT_WARP_REVEAL_PROGRESS, {
                    firstFrameRendered: true,
                    cadenceHealthy: false,
                });
                const dismissedWhileStalled = dismissals.length;
                onProgress(BOOT_WARP_REVEAL_PROGRESS, {
                    firstFrameRendered: true,
                    cadenceHealthy: true,
                });
                return {
                    status: 'complete',
                    firstFrameRendered: true,
                    durationMs: 6500,
                    progress: 1,
                    dismissedWhileStalled,
                };
            }),
            fadeOut: vi.fn(() => Promise.resolve()),
        };

        const result = await playBootWarpHandoff({
            warpTransition,
            urlParams: new URLSearchParams('warpDur=100'),
            introAnimation: { revealTitle: vi.fn() },
            dismissStartupShell: vi.fn((reason) => dismissals.push(reason)),
            soundManager: { playOneShotFile: vi.fn() },
            setTimeoutFn: (callback) => { callback(); return 1; },
        });

        expect(result.dismissedWhileStalled).toBe(0);
        expect(dismissals).toEqual(['warp-handoff']);
    });

    it('hands over anyway when slow hardware never reaches a healthy cadence', async () => {
        const clock = mockPerformanceNow(100);
        const {
            BOOT_WARP_CADENCE_GRACE_MS,
            BOOT_WARP_REVEAL_PROGRESS,
            playBootWarpHandoff,
        } = await import('../../src/ui/boot-warp-startup.js');
        const dismissals = [];
        const warpTransition = {
            play: vi.fn(async ({ onProgress }) => {
                // A machine that simply renders slowly: never healthy, but never frozen.
                const stalled = { firstFrameRendered: true, cadenceHealthy: false };
                onProgress(BOOT_WARP_REVEAL_PROGRESS, stalled);
                const dismissedImmediately = dismissals.length;
                clock.advance(BOOT_WARP_CADENCE_GRACE_MS);
                onProgress(BOOT_WARP_REVEAL_PROGRESS + 0.01, stalled);
                const dismissedAfterGrace = dismissals.length;
                onProgress(1, stalled);
                return {
                    status: 'complete',
                    firstFrameRendered: true,
                    durationMs: 6500,
                    progress: 1,
                    dismissedImmediately,
                    dismissedAfterGrace,
                };
            }),
            fadeOut: vi.fn(() => Promise.resolve()),
        };

        const result = await playBootWarpHandoff({
            warpTransition,
            urlParams: new URLSearchParams('warpDur=100'),
            introAnimation: { revealTitle: vi.fn() },
            dismissStartupShell: vi.fn((reason) => dismissals.push(reason)),
            soundManager: { playOneShotFile: vi.fn() },
            setTimeoutFn: (callback, ms) => { clock.advance(ms); callback(); return 1; },
        });

        // Held at first, handed over once the grace expired — the ident never overstays.
        expect(result.dismissedImmediately).toBe(0);
        expect(result.dismissedAfterGrace).toBe(1);
        expect(result.shellDismissed).toBe(true);
        clock.restore();
    });

    it('falls back without quick-dismissing when play fails before the first visible frame', async () => {
        const { playBootWarpHandoff } = await import('../../src/ui/boot-warp-startup.js');
        const warpTransition = {
            play: vi.fn(async () => ({
                status: 'render-failed-before-visible',
                firstFrameRendered: false,
                durationMs: 6500,
                progress: 0,
            })),
            fadeOut: vi.fn(),
        };
        const introAnimation = { revealTitle: vi.fn() };
        const dismissStartupShell = vi.fn();

        const result = await playBootWarpHandoff({
            warpTransition,
            introAnimation,
            dismissStartupShell,
        });

        expect(result).toMatchObject({
            status: 'render-failed-before-visible',
            shellDismissed: false,
            firstFrameRendered: false,
            visibleMs: 0,
        });
        expect(warpTransition.fadeOut).not.toHaveBeenCalled();
        expect(introAnimation.revealTitle).not.toHaveBeenCalled();
        expect(dismissStartupShell).not.toHaveBeenCalled();
    });

    it('does not unlock or restart the connected title after an active handoff is aborted', async () => {
        const { playBootWarpHandoff } = await import('../../src/ui/boot-warp-startup.js');
        const controller = new AbortController();
        const introAnimation = { revealTitle: vi.fn(), enableInteraction: vi.fn() };
        const warpTransition = {
            play: vi.fn(async ({ onProgress }) => {
                onProgress(0.1, { firstFrameRendered: true });
                return {
                    status: 'disposed',
                    firstFrameRendered: true,
                    durationMs: 6500,
                    progress: 0.1,
                };
            }),
            fadeOut: vi.fn(),
        };
        const dismissStartupShell = vi.fn(() => controller.abort());

        const result = await playBootWarpHandoff({
            warpTransition,
            introAnimation,
            dismissStartupShell,
            signal: controller.signal,
        });

        expect(result).toMatchObject({
            status: 'startup-pipeline-aborted',
            shellDismissed: true,
            titleRevealed: false,
        });
        expect(warpTransition.fadeOut).not.toHaveBeenCalled();
        expect(introAnimation.revealTitle).toHaveBeenCalledExactlyOnceWith('warp-progress', {
            deferInteraction: true,
            connectDurationMs: 3200,
        });
        expect(introAnimation.enableInteraction).not.toHaveBeenCalled();
    });

    it('routes a disabled warp through the orchestrator CSS fallback', async () => {
        const { playBootWarpStartupSequence } = await import(
            '../../src/ui/boot-warp-orchestrator.js'
        );
        const shellDismissal = deferred();
        const dismissStartupShell = vi.fn(() => shellDismissal.promise);
        const startupPipeline = {
            signal: new AbortController().signal,
            waitForStep: (value) => Promise.resolve(value),
            trackVisual: vi.fn(),
            releaseVisual: vi.fn(),
            disposeVisuals: vi.fn(),
        };

        const introAnimation = { revealTitle: vi.fn(() => true) };
        const result = await playBootWarpStartupSequence({
            urlParams: new URLSearchParams('noBootWarp=1'),
            introAnimation,
            dismissStartupShell,
            startupPipeline,
        });

        expect(result).toMatchObject({
            status: 'css-fallback',
            shellDismissed: false,
        });
        // The fallback plays the same connected arrival as the warp, without the GPU transition.
        expect(dismissStartupShell).toHaveBeenCalledWith('intro-begin', { quick: true, durationMs: 3200 });
        expect(startupPipeline.trackVisual).not.toHaveBeenCalled();

        let surfaceReady = false;
        result.surfaceReadyPromise.then(() => { surfaceReady = true; });
        await Promise.resolve();
        expect(surfaceReady).toBe(false);

        shellDismissal.resolve();
        await result.surfaceReadyPromise;
        expect(surfaceReady).toBe(true);
    });

    it('reveals the WebGL intro without allocating or retrying a GPU transition', async () => {
        vi.stubGlobal('navigator', { gpu: {} });
        const { playBootWarpStartupSequence } = await import(
            '../../src/ui/boot-warp-orchestrator.js'
        );
        const dismissStartupShell = vi.fn();
        const startupPipeline = {
            signal: new AbortController().signal,
            waitForStep: (value) => Promise.resolve(value),
            trackVisual: vi.fn(),
            releaseVisual: vi.fn(),
            disposeVisuals: vi.fn(),
        };

        const introAnimation = {
            rendererReady: Promise.resolve(),
            titleReady: Promise.resolve(),
            getWebGPUDevice: () => null,
            postponeTitleSafety: vi.fn(),
            revealTitle: vi.fn(() => true),
        };
        const result = await playBootWarpStartupSequence({
            introAnimation,
            dismissStartupShell,
            startupPipeline,
        });

        expect(result.status).toBe('css-fallback');
        expect(dismissStartupShell).toHaveBeenCalledWith('intro-begin', { quick: true, durationMs: 3200 });
        // The WebGL intro's title is connected to the loading wordmark, its input held until it lands.
        expect(introAnimation.revealTitle).toHaveBeenCalledExactlyOnceWith('css-fallback', {
            deferInteraction: true,
            connectDurationMs: 3200,
        });
        expect(startupPipeline.trackVisual).not.toHaveBeenCalled();
        expect(rendererMocks.bootRendererInit).not.toHaveBeenCalled();
    });

    it('holds the ident until the intro title exists before the wordmark travels (phone, no warp)', async () => {
        const { playBootWarpStartupSequence } = await import(
            '../../src/ui/boot-warp-orchestrator.js'
        );
        const titleReady = deferred();
        const dismissStartupShell = vi.fn();
        const introAnimation = {
            titleReady: titleReady.promise,
            postponeTitleSafety: vi.fn(),
            revealTitle: vi.fn(() => true),
        };
        const startupPipeline = {
            signal: new AbortController().signal,
            waitForStep: (value) => Promise.resolve(value),
        };

        const sequence = playBootWarpStartupSequence({
            urlParams: new URLSearchParams('noBootWarp=1'),
            introAnimation,
            dismissStartupShell,
            startupPipeline,
        });
        // The intro is still starting its renderer: its title is not built yet.
        await vi.waitFor(() => expect(introAnimation.postponeTitleSafety).toHaveBeenCalled());
        await Promise.resolve();
        await Promise.resolve();
        expect(introAnimation.revealTitle).not.toHaveBeenCalled();
        expect(dismissStartupShell).not.toHaveBeenCalled();

        titleReady.resolve();
        await sequence;
        expect(introAnimation.revealTitle).toHaveBeenCalledExactlyOnceWith('css-fallback', {
            deferInteraction: true,
            connectDurationMs: 3200,
        });
        expect(dismissStartupShell).toHaveBeenCalledExactlyOnceWith('intro-begin', { quick: true, durationMs: 3200 });
    });

    it('fades the ident out whole when its wordmark has no title to land on', async () => {
        const { playBootWarpStartupSequence } = await import(
            '../../src/ui/boot-warp-orchestrator.js'
        );
        const dismissStartupShell = vi.fn();
        // Already revealed (the safety fired), or no title: the wordmark cannot travel.
        const introAnimation = { titleReady: Promise.resolve(), revealTitle: vi.fn(() => false) };

        await playBootWarpStartupSequence({
            urlParams: new URLSearchParams('noBootWarp=1'),
            introAnimation,
            dismissStartupShell,
            startupPipeline: { waitForStep: (value) => Promise.resolve(value) },
        });

        expect(dismissStartupShell).toHaveBeenCalledExactlyOnceWith('intro-begin', {});
    });

    it('bounds the wait for the intro title', async () => {
        const { waitForIntroTitle } = await import('../../src/ui/boot-warp-startup.js');
        await expect(waitForIntroTitle({ titleReady: new Promise(() => {}) }, { timeoutMs: 5 }))
            .resolves.toBe(false);
        await expect(waitForIntroTitle({ titleReady: Promise.resolve() })).resolves.toBe(true);
        await expect(waitForIntroTitle({})).resolves.toBe(true);
    });

    it('connects the loading wordmark only to a title that exists', async () => {
        const dom = installDom();
        dom.getElementById = (id) => dom.body.querySelector(`#${id}`);
        // The handoff writes its landing geometry as custom properties.
        dom.createElement = (tagName) => {
            const element = createElement(tagName);
            element.style.setProperty = (key, value) => { element.style[key] = value; };
            return element;
        };
        const shell = dom.createElement('div');
        shell.id = 'startup-shell';
        const name = dom.createElement('div');
        name.className = 'startup-logo__name';
        const wordmark = dom.createElement('div');
        wordmark.className = 'startup-logo__name-text';
        name.appendChild(wordmark);
        shell.appendChild(name);
        dom.body.appendChild(shell);
        const { IntroAnimation } = await import('../../src/ui/intro-animation.js');
        const makeIntro = () => {
            const intro = new IntroAnimation();
            intro.titleDeferred = true;
            intro.titleRevealed = false;
            intro.interactionEnabled = false;
            intro.initRenderer = vi.fn().mockResolvedValue('failed');
            return intro;
        };

        // Revealed while the renderer is still starting: there is no title to travel into yet.
        const early = makeIntro();
        expect(early.revealTitle('css-fallback', { deferInteraction: true, connectDurationMs: 3200 })).toBe(false);
        await early.createIntroHTML();
        expect(early.interactionLockedUntil).toBe(0);
        expect(early.container.querySelector('.intro-title-container').classList.contains('intro-title-connected'))
            .toBe(false);

        const intro = makeIntro();
        let titleReady = false;
        intro._titleReadyResolve = () => {
            titleReady = Boolean(intro.container.querySelector('.intro-title'));
        };
        await intro.createIntroHTML();
        expect(titleReady).toBe(true);
        expect(intro.revealTitle('css-fallback', { deferInteraction: true, connectDurationMs: 3200 })).toBe(true);
        expect(intro.container.querySelector('.intro-title-container').classList.contains('intro-title-connected'))
            .toBe(true);
        expect(intro.interactionLockedUntil).toBeGreaterThan(0);
        intro.stopWordmarkHandoff();
    });
});

describe('boot warp prewarm budget', () => {
    it('primes with sync render after renderer init', async () => {
        installDom();
        const { BootWarpTransition } = await import('../../src/ui/boot-warp-transition.js');
        const transition = new BootWarpTransition();

        await expect(transition.prewarm({ timeoutMs: 100 })).resolves.toBe(true);

        expect(rendererMocks.bootCompute).toHaveBeenCalledWith({ id: 'compute-node' });
        expect(rendererMocks.bootRender).toHaveBeenCalled();
        expect(rendererMocks.bootRenderAsync).not.toHaveBeenCalled();
        expect(transition.lastPrewarmStatus).toBe('ready');
    });

    it('compiles the particle pipeline through compileAsync before the synchronous prime', async () => {
        installDom();
        const order = [];
        rendererMocks.bootCompileAsync = vi.fn(async () => { order.push('compileAsync'); });
        rendererMocks.bootCompute.mockImplementation(() => { order.push('compute'); });
        rendererMocks.bootRender.mockImplementation(() => { order.push('render'); });
        const { BootWarpTransition } = await import('../../src/ui/boot-warp-transition.js');
        const transition = new BootWarpTransition();

        await expect(transition.prewarm({ timeoutMs: 100 })).resolves.toBe(true);

        // Async first: the heavy render pipeline must never be created by a sync render(),
        // which compiles on the GPU process main thread and freezes the ident on screen.
        expect(rendererMocks.bootCompileAsync).toHaveBeenCalledTimes(1);
        expect(order[0]).toBe('compileAsync');
        expect(order.slice(1)).toContain('render');
        expect(transition.lastPrewarmStatus).toBe('ready');
    });

    it('disposes and reports timeout when full prewarm exceeds the hard budget', async () => {
        vi.useFakeTimers();
        installDom();
        rendererMocks.bootRendererInit.mockReturnValue(new Promise(() => {}));
        const { BootWarpTransition } = await import('../../src/ui/boot-warp-transition.js');
        const transition = new BootWarpTransition();

        const resultPromise = transition.prewarm({ timeoutMs: 5 });
        await vi.advanceTimersByTimeAsync(5);

        await expect(resultPromise).resolves.toBe(false);
        expect(transition.lastPrewarmStatus).toBe('prewarm-timeout');
        expect(rendererMocks.bootRendererDispose).toHaveBeenCalled();
    });

    it('does not consume progress while waiting for the first play frame', async () => {
        installDom();
        const clock = mockPerformanceNow(1000);
        const raf = installRafQueue();
        const { BootWarpTransition } = await import('../../src/ui/boot-warp-transition.js');
        const transition = new BootWarpTransition();
        await transition.prewarm({ timeoutMs: 100 });

        const progress = [];
        const playPromise = transition.play({
            durationMs: 6500,
            onProgress: (p) => progress.push(p),
        });

        expect(raf.length).toBe(1);
        clock.advance(9000);
        raf.runNext();
        await Promise.resolve();

        expect(progress[0]).toBe(0);

        for (let i = 0; i < 400 && raf.length > 0; i += 1) {
            clock.advance(60);
            raf.runNext();
        }
        await expect(playPromise).resolves.toMatchObject({
            status: 'complete',
            firstFrameRendered: true,
            progress: 1,
        });
        clock.restore();
    });

    it('advances the flight on clamped rendered frames so a stall cannot skip past it', async () => {
        installDom();
        const clock = mockPerformanceNow(1000);
        const raf = installRafQueue();
        const {
            BOOT_WARP_HEALTHY_FRAMES_FOR_REVEAL,
            BOOT_WARP_MAX_FRAME_DELTA_MS,
        } = await import('../../src/ui/boot-warp-startup.js');
        const { BootWarpTransition } = await import('../../src/ui/boot-warp-transition.js');
        const transition = new BootWarpTransition();
        await transition.prewarm({ timeoutMs: 100 });

        const durationMs = 6500;
        const samples = [];
        const playPromise = transition.play({
            durationMs,
            onProgress: (p, state) => samples.push({ p, ...state }),
        });

        raf.runNext();
        expect(samples[0].p).toBe(0);

        // A multi-second compositor stall (cold pipeline compile) contributes at most one
        // clamped frame — the old wall clock jumped straight to the middle of the flight.
        clock.advance(9000);
        raf.runNext();
        expect(samples[1].p).toBeCloseTo(BOOT_WARP_MAX_FRAME_DELTA_MS / durationMs, 6);
        expect(samples[1].cadenceHealthy).toBe(false);

        // Recovery edge. Pinning the TRUE state (not just the false one) is what stops the
        // producer being reverted to a constant, and requiring more than one good frame is
        // the actual contract: a single frame after a stall does not prove frames are
        // flowing again, which is exactly what the ident is being handed over on.
        expect(BOOT_WARP_HEALTHY_FRAMES_FOR_REVEAL).toBeGreaterThan(1);
        clock.advance(60);
        raf.runNext();
        expect(samples[samples.length - 1].cadenceHealthy).toBe(false);

        let framesToHealthy = 1;
        while (framesToHealthy < 10 && !samples[samples.length - 1].cadenceHealthy) {
            clock.advance(60);
            raf.runNext();
            framesToHealthy += 1;
        }
        expect(samples[samples.length - 1].cadenceHealthy).toBe(true);
        expect(framesToHealthy).toBe(BOOT_WARP_HEALTHY_FRAMES_FOR_REVEAL);

        for (let i = 0; i < 400 && raf.length > 0; i += 1) {
            clock.advance(60);
            raf.runNext();
        }

        const result = await playPromise;
        expect(result.status).toBe('complete');
        // Every millisecond of the flight was played, even though wall clock ran far longer.
        expect(result.elapsedMs).toBeGreaterThanOrEqual(durationMs);
        expect(result.wallElapsedMs).toBeGreaterThan(durationMs + 8000);
        clock.restore();
    });

    it('hands the ident over at the reveal beat when the real flight drives the real handoff', async () => {
        // End-to-end across the seam the other tests fake: a REAL BootWarpTransition.play()
        // feeding the REAL playBootWarpHandoff. Every other test hand-authors the progress
        // state, so a producer that stopped reporting a healthy cadence would slip through
        // them all and quietly demote every boot to the 1500ms grace path.
        installDom();
        const clock = mockPerformanceNow(1000);
        const raf = installRafQueue();
        const {
            BOOT_WARP_REVEAL_PROGRESS,
            playBootWarpHandoff,
        } = await import('../../src/ui/boot-warp-startup.js');
        const { BootWarpTransition } = await import('../../src/ui/boot-warp-transition.js');
        const transition = new BootWarpTransition();
        await transition.prewarm({ timeoutMs: 100 });

        let latestProgress = 0;
        let dismissedAtProgress = null;
        const observedTransition = {
            // Observe only — the real play() still produces the state and the real handoff
            // still consumes it.
            play: (opts) => transition.play({
                ...opts,
                onProgress: (p, state) => {
                    latestProgress = p;
                    opts.onProgress?.(p, state);
                },
            }),
            fadeOut: () => Promise.resolve(),
        };

        const handoffPromise = playBootWarpHandoff({
            warpTransition: observedTransition,
            urlParams: new URLSearchParams(),
            introAnimation: { revealTitle: vi.fn() },
            soundManager: { playOneShotFile: vi.fn() },
            dismissStartupShell: vi.fn(() => { dismissedAtProgress = latestProgress; }),
            setTimeoutFn: (callback, ms) => { clock.advance(ms); callback(); return 1; },
        });

        for (let i = 0; i < 2000 && raf.length > 0; i += 1) {
            clock.advance(16);
            raf.runNext();
        }

        const result = await handoffPromise;
        expect(result.shellDismissed).toBe(true);
        expect(result.status).toBe('complete');
        // Handed over on the ignition beat, NOT mid-flight (the reported bug was 0.477) and
        // not on the slow-hardware grace fallback (~0.29 at this duration).
        expect(dismissedAtProgress).toBeGreaterThanOrEqual(BOOT_WARP_REVEAL_PROGRESS);
        expect(dismissedAtProgress).toBeLessThan(0.1);
        clock.restore();
    });

    it('holds prewarm until the GPU has executed the primed frames', async () => {
        installDom();
        const drained = deferred();
        const device = {
            queue: { onSubmittedWorkDone: vi.fn(() => drained.promise) },
        };
        const { BootWarpTransition } = await import('../../src/ui/boot-warp-transition.js');
        const transition = new BootWarpTransition({ device });

        let settled = null;
        const prewarmPromise = transition.prewarm({ timeoutMs: 5000 })
            .then((value) => { settled = value; return value; });

        for (let i = 0; i < 30; i += 1) {
            // eslint-disable-next-line no-await-in-loop -- draining pending microtasks
            await Promise.resolve();
        }
        expect(device.queue.onSubmittedWorkDone).toHaveBeenCalled();
        // The pipelines are queued but the driver may still be compiling — reporting ready
        // here is what let the compile land inside play() and starve the flight.
        expect(settled).toBeNull();
        expect(transition.lastPrewarmStatus).not.toBe('ready');

        drained.resolve();
        await expect(prewarmPromise).resolves.toBe(true);
        expect(transition.lastPrewarmStatus).toBe('ready');
    });

    it('reports render-failed-before-visible when first play render throws', async () => {
        installDom();
        installRafQueue();
        const { BootWarpTransition } = await import('../../src/ui/boot-warp-transition.js');
        const transition = new BootWarpTransition();
        await transition.prewarm({ timeoutMs: 100 });
        rendererMocks.bootRender.mockImplementationOnce(() => {
            throw new Error('first frame exploded');
        });

        const resultPromise = transition.play({ durationMs: 6500 });
        requestAnimationFrame.mock.calls[0][0]();

        await expect(resultPromise).resolves.toMatchObject({
            status: 'render-failed-before-visible',
            firstFrameRendered: false,
        });
    });

    it('settles active playback when the startup pipeline disposes the warp', async () => {
        installDom();
        installRafQueue();
        const { BootWarpTransition } = await import('../../src/ui/boot-warp-transition.js');
        const transition = new BootWarpTransition();
        await transition.prewarm({ timeoutMs: 100 });

        const playPromise = transition.play({ durationMs: 6500 });
        transition.dispose();

        await expect(playPromise).resolves.toMatchObject({
            status: 'disposed',
            firstFrameRendered: false,
            durationMs: 6500,
        });
        expect(cancelAnimationFrame).toHaveBeenCalled();
    });

    it('skips boot warp for explicit disable and forced WebGL flags', async () => {
        vi.stubGlobal('navigator', { gpu: {} });
        vi.stubGlobal('window', {
            matchMedia: () => ({ matches: false }),
        });
        const { BootWarpTransition } = await import('../../src/ui/boot-warp-transition.js');

        expect(BootWarpTransition.isSupported(new URLSearchParams('noBootWarp=1'))).toBe(false);
        expect(BootWarpTransition.isSupported(new URLSearchParams('forceWebGL=1'))).toBe(false);
    });
});
