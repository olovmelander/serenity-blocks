import {
    afterEach, beforeEach, describe, expect, it, vi,
} from 'vitest';
import { looseNode, looseWindow } from './helpers/loose-dom.js';

const STAGE_MODULE = '../../src/ui/effects/breathing/stage/breath-stage.js';

let BreathStage;
let hosts;
let frames;
let doc;
let webgpu;

beforeEach(async () => {
    vi.resetModules();
    hosts = [];
    frames = new Map();
    webgpu = true;
    let nextFrame = 1;
    vi.stubGlobal('requestAnimationFrame', vi.fn((callback) => {
        const id = nextFrame++;
        frames.set(id, callback);
        return id;
    }));
    vi.stubGlobal('cancelAnimationFrame', vi.fn((id) => frames.delete(id)));
    doc = looseNode();
    Object.defineProperty(doc, 'hidden', { get: () => false });
    vi.stubGlobal('document', doc);
    vi.stubGlobal('window', looseWindow({ devicePixelRatio: 1, matchMedia: () => ({ matches: false }) }));
    vi.stubGlobal('navigator', { gpu: {} });
    vi.doMock('three/webgpu', () => ({
        WebGPURenderer: class {
            constructor() {
                this.domElement = looseNode('canvas');
                this.backend = { isWebGPUBackend: webgpu, device: { lost: new Promise(() => {}) } };
            }

            init() { return Promise.resolve(); }

            setPixelRatio() {}

            setSize() {}

            dispose() {}
        },
        Scene: class {},
        PerspectiveCamera: class {},
        NoToneMapping: 0,
        SRGBColorSpace: 'srgb',
    }));
    vi.doMock('../../src/rendering/async-render-pipelines.js', () => ({
        beginAsyncRenderPipelines: () => ({ settle: () => Promise.resolve(), end: () => {} }),
        preloadAsyncRenderPipelines: () => Promise.resolve(),
    }));
    vi.doMock('../../src/ui/effects/breathing/stage/breath-world-host.js', () => ({
        BREATH_QUALITY: {
            High: { pixelRatio: 1.5, maxPixels: 2.4e6, frameInterval: 0 },
            Low: { pixelRatio: 1, maxPixels: 1e6, frameInterval: 1000 / 30 },
        },
        BreathWorldHost: class {
            constructor() {
                this.worldId = null;
                this.renders = 0;
                this.compilesAhead = true;
                this.prepareWorld = vi.fn(() => true);
                this.compilePrepared = vi.fn(() => Promise.resolve());
                this.discardPrepared = vi.fn();
                hosts.push(this);
            }

            setWorld(id) { this.worldId = id; return id; }

            setReducedMotion() {}

            setFocus() {}

            setSessionPhase() {}

            setBreath() {}

            setSize() {}

            step() {}

            render() { this.renders += 1; }

            getDiagnostics() { return {}; }

            dispose() {}
        },
    }));
    ({ BreathStage } = await import(STAGE_MODULE));
});

afterEach(() => {
    vi.unstubAllGlobals();
    vi.doUnmock('three/webgpu');
    vi.doUnmock('../../src/rendering/async-render-pipelines.js');
    vi.doUnmock('../../src/ui/effects/breathing/stage/breath-world-host.js');
});

describe('breath stage', () => {
    it('shows its first world once its pipelines are settled', async () => {
        const states = [];
        const stage = new BreathStage(looseNode(), { onState: (state) => states.push(state) });
        stage.setWorld('zen-garden');
        await stage.start();
        expect(states).toEqual(['veiled', 'ready']);
        expect(hosts[0].worldId).toBe('zen-garden');
        stage.dispose();
    });

    it('says its world is ready again when restarted on the world it already shows', async () => {
        // The guide drops its live mark when a practice ends (or goes over the theme); a parked
        // stage started again on the same world compiles nothing, but must still be shown.
        const states = [];
        const stage = new BreathStage(looseNode(), { onState: (state) => states.push(state) });
        stage.setWorld('zen-garden');
        await stage.start();
        stage.stop();
        states.length = 0;
        const rendersBefore = hosts[0].renders;
        stage.setWorld('zen-garden');
        await stage.start();
        expect(states).toEqual(['ready']);
        // A fresh frame is drawn before the canvas is shown again.
        expect(hosts[0].renders).toBeGreaterThan(rendersBefore);
        stage.dispose();
    });

    it('swaps (and reports it) when restarted on another world', async () => {
        const states = [];
        const stage = new BreathStage(looseNode(), { onState: (state) => states.push(state) });
        stage.setWorld('zen-garden');
        await stage.start();
        stage.stop();
        states.length = 0;
        stage.setWorld('calm-sleep');
        await stage.start();
        expect(states).toEqual(['veiled', 'ready']);
        expect(hosts[0].worldId).toBe('calm-sleep');
        stage.dispose();
    });

    it('prepares a world behind the closed guide without running a frame loop', async () => {
        const states = [];
        const stage = new BreathStage(looseNode(), { onState: (state) => states.push(state) });
        await stage.prepare('calm-sleep');
        expect(hosts[0].worldId).toBe('calm-sleep');
        expect(states).toEqual(['veiled', 'ready']);
        expect(frames.size).toBe(0);
        // Starting on it swaps nothing: it says it is ready and the frame loop begins.
        states.length = 0;
        stage.setWorld('calm-sleep');
        await stage.start();
        expect(states).toEqual(['ready']);
        expect(frames.size).toBe(1);
        stage.dispose();
    });

    it('leaves the swap to a start that comes while it prepares', async () => {
        const states = [];
        const stage = new BreathStage(looseNode(), { onState: (state) => states.push(state) });
        const preparing = stage.prepare('calm-sleep');
        stage.setWorld('ocean-breath');
        await Promise.all([preparing, stage.start()]);
        expect(hosts[0].worldId).toBe('ocean-breath');
        expect(states).toEqual(['veiled', 'ready']);
        stage.dispose();
    });

    it('can prepare the WebGL2 breathing stage when access to WebGPU throws', async () => {
        webgpu = false;
        vi.stubGlobal('navigator', { get gpu() { throw new DOMException('Denied', 'SecurityError'); } });
        const stage = new BreathStage(looseNode());
        try {
            await stage.prepare('calm-sleep');
            expect(stage.backend).toBe('webgl2');
        } finally {
            stage.dispose();
        }
    });

    it('only starts the renderer when it would compile synchronously (WebGL2)', async () => {
        webgpu = false;
        const states = [];
        const stage = new BreathStage(looseNode(), { onState: (state) => states.push(state) });
        await stage.prepare('calm-sleep');
        expect(stage.backend).toBe('webgl2');
        expect(hosts[0].worldId).toBeNull();
        expect(states).toEqual([]);
        stage.dispose();
    });

    it('stops drawing once stopped and cancels its frame on dispose', async () => {
        const stage = new BreathStage(looseNode());
        stage.setWorld('zen-garden');
        await stage.start();
        expect(frames.size).toBe(1);
        stage.stop();
        expect(frames.size).toBe(0);
        await stage.start();
        expect(frames.size).toBe(1);
        stage.dispose();
        expect(frames.size).toBe(0);
        expect(doc.listenerCount('visibilitychange')).toBe(0);
    });
});

describe('breath stage, its frame rate', () => {
    const capAt = (targetFrameRate) => {
        window.serenityBlocks = { settingsManager: { get: () => ({ targetFrameRate }) } };
    };

    async function onScreen(options) {
        const stage = new BreathStage(looseNode(), options);
        stage.setWorld('zen-garden');
        await stage.start();
        return stage;
    }

    let now;
    beforeEach(() => { now = 1000; });

    /** Runs the frame loop on a display of `hz` for two seconds: the frames it drew a second. */
    function drawnPerSecond(hz) {
        const before = hosts[0].renders;
        for (let i = 0; i < hz * 2; i += 1) {
            now += 1000 / hz;
            const due = [...frames.values()];
            frames.clear();
            for (const callback of due) callback(now);
        }
        return (hosts[0].renders - before) / 2;
    }

    it('draws at the player\'s Target Frame Rate on a faster display, as the themes do', async () => {
        capAt(60);
        const stage = await onScreen();
        expect(drawnPerSecond(240)).toBeCloseTo(60, 0);
        stage.dispose();
    });

    it('backs off WebGL2 resolution only after sustained misses and draws once per frame', async () => {
        webgpu = false;
        capAt(60);
        const stage = await onScreen({ quality: 'Low' });
        const resize = vi.spyOn(stage, 'resize');
        for (let i = 0; i < 4; i++) drawnPerSecond(60);
        expect(stage.bufferScale).toBe(1);
        drawnPerSecond(15);
        expect(resize).not.toHaveBeenCalled();
        for (let i = 0; i < 9; i++) expect(drawnPerSecond(15)).toBeCloseTo(15, 0);
        expect(stage.bufferScale).toBe(0.72);
        expect(resize).toHaveBeenCalledTimes(2);
        expect(resize).toHaveBeenLastCalledWith(false);
        stage.dispose();
    });

    it('never falls below the target on a display that matches it', async () => {
        capAt(60);
        const stage = await onScreen();
        expect(drawnPerSecond(60)).toBeCloseTo(60, 0);
        stage.dispose();
    });

    it('reads the Target Frame Rate live, so a change in Settings shows at once', async () => {
        capAt(60);
        const stage = await onScreen();
        drawnPerSecond(240);
        capAt(30);
        expect(drawnPerSecond(240)).toBeCloseTo(30, 0);
        stage.dispose();
    });

    it('draws every refresh when uncapped, or with no settings to read', async () => {
        capAt(0);
        const stage = await onScreen();
        expect(drawnPerSecond(240)).toBeCloseTo(240, 0);
        delete window.serenityBlocks;
        expect(drawnPerSecond(240)).toBeCloseTo(240, 0);
        stage.dispose();
    });

    it('keeps the cheap tiers\' own 30 when the player allows more', async () => {
        capAt(60);
        const stage = await onScreen({ quality: 'Low' });
        expect(drawnPerSecond(240)).toBeCloseTo(30, 0);
        stage.dispose();
    });

    it('keeps the system\'s reduced motion at 30, as before', async () => {
        window.matchMedia = () => ({ matches: true });
        capAt(60);
        const stage = await onScreen();
        expect(drawnPerSecond(240)).toBeCloseTo(30, 0);
        stage.dispose();
    });

    it('lifts the player\'s cap with ?noThemeFpsCap=1, as for the themes (benches)', async () => {
        window.location = { search: '?noThemeFpsCap=1' };
        capAt(60);
        const stage = await onScreen();
        expect(drawnPerSecond(240)).toBeCloseTo(240, 0);
        stage.dispose();
    });
});

describe('breath stage, the next world built ahead', () => {
    beforeEach(() => { vi.useFakeTimers(); });
    afterEach(() => { vi.useRealTimers(); });

    async function onScreen(id = 'zen-garden') {
        const stage = new BreathStage(looseNode());
        stage.setWorld(id);
        const starting = stage.start();
        await vi.advanceTimersByTimeAsync(100);
        await starting;
        return stage;
    }

    it('builds the next world once the one on screen has settled, and a moment more', async () => {
        const stage = await onScreen();
        const preparing = stage.prepareNext('calm-sleep');
        await vi.advanceTimersByTimeAsync(1900);
        expect(hosts[0].prepareWorld).not.toHaveBeenCalled();
        await vi.advanceTimersByTimeAsync(200);
        await preparing;
        expect(hosts[0].prepareWorld).toHaveBeenCalledWith('calm-sleep');
        expect(hosts[0].compilePrepared).toHaveBeenCalledOnce();
        // What is on screen is untouched.
        expect(hosts[0].worldId).toBe('zen-garden');
        stage.dispose();
    });

    it('waits for a stage change in progress before building ahead', async () => {
        const stage = await onScreen();
        // A stage change: a 420 ms dip, then its pipelines settle (and only then is it ready).
        stage.setWorld('coherence');
        const preparing = stage.prepareNext('calm-sleep');
        await vi.advanceTimersByTimeAsync(2000);
        expect(hosts[0].worldId).toBe('coherence');
        expect(hosts[0].prepareWorld).not.toHaveBeenCalled();
        await vi.advanceTimersByTimeAsync(500);
        await preparing;
        expect(hosts[0].prepareWorld).toHaveBeenCalledWith('calm-sleep');
        stage.dispose();
    });

    it('serves only the latest request', async () => {
        const stage = await onScreen();
        stage.prepareNext('calm-sleep');
        await vi.advanceTimersByTimeAsync(1000);
        const preparing = stage.prepareNext('ocean-breath');
        await vi.advanceTimersByTimeAsync(4000);
        await preparing;
        expect(hosts[0].prepareWorld.mock.calls).toEqual([['ocean-breath']]);
        stage.dispose();
    });

    it('drops what it built ahead when nothing comes next', async () => {
        const stage = await onScreen();
        await stage.prepareNext(null);
        expect(hosts[0].discardPrepared).toHaveBeenCalledOnce();
        expect(hosts[0].prepareWorld).not.toHaveBeenCalled();
        stage.dispose();
    });

    it('lets the last stage change adopt what was built for it before anything is dropped', async () => {
        const stage = await onScreen();
        const setWorld = vi.spyOn(hosts[0], 'setWorld');
        // A session's last stage: its world is asked for, and in the same moment nothing next.
        stage.setWorld('coherence');
        await stage.prepareNext(null);
        expect(hosts[0].discardPrepared).not.toHaveBeenCalled();
        // The dip ends and the swap takes the world built ahead; only then is the rest dropped.
        await vi.advanceTimersByTimeAsync(1000);
        expect(setWorld).toHaveBeenCalledWith('coherence');
        expect(hosts[0].discardPrepared).toHaveBeenCalledOnce();
        expect(setWorld.mock.invocationCallOrder[0]).toBeLessThan(hosts[0].discardPrepared.mock.invocationCallOrder[0]);
        stage.dispose();
    });

    it('keeps a request for the next world that comes during the change', async () => {
        const stage = await onScreen();
        stage.setWorld('coherence');
        stage.prepareNext(null);
        const preparing = stage.prepareNext('calm-sleep');
        await vi.advanceTimersByTimeAsync(5000);
        await preparing;
        // The newer request stands: nothing is dropped after the change, the next world is built.
        expect(hosts[0].discardPrepared).not.toHaveBeenCalled();
        expect(hosts[0].prepareWorld).toHaveBeenCalledWith('calm-sleep');
        stage.dispose();
    });

    it('builds nothing ahead on WebGL2, where compiling would stall what is on screen', async () => {
        webgpu = false;
        const stage = await onScreen();
        const preparing = stage.prepareNext('calm-sleep');
        await vi.advanceTimersByTimeAsync(5000);
        await preparing;
        expect(stage.backend).toBe('webgl2');
        expect(hosts[0].prepareWorld).not.toHaveBeenCalled();
        stage.dispose();
    });

    it('builds nothing ahead on a tier that cannot compile ahead', async () => {
        const stage = await onScreen();
        hosts[0].compilesAhead = false;
        const preparing = stage.prepareNext('calm-sleep');
        await vi.advanceTimersByTimeAsync(3000);
        await preparing;
        expect(hosts[0].prepareWorld).not.toHaveBeenCalled();
        stage.dispose();
    });

    it('builds nothing once disposed', async () => {
        const stage = await onScreen();
        const preparing = stage.prepareNext('calm-sleep');
        await vi.advanceTimersByTimeAsync(500);
        stage.dispose();
        await vi.advanceTimersByTimeAsync(3000);
        await preparing;
        expect(hosts[0].prepareWorld).not.toHaveBeenCalled();
    });
});
