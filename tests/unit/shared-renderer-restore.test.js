import {
    afterEach, beforeEach, describe, expect, it, vi,
} from 'vitest';
import { WebGLRenderer } from '../../src/rendering/renderer.js';
import { BaseTheme } from '../../src/themes/base-theme.js';

class IndependentTheme extends BaseTheme {}

let shared;
let theme;
let restore;
let invalidDeletes;

beforeEach(() => {
    vi.stubGlobal('window', Object.assign(new EventTarget(), { innerWidth: 1280, innerHeight: 720 }));
    vi.stubGlobal('document', { getElementById: () => null, querySelectorAll: () => [] });
    vi.stubGlobal('requestAnimationFrame', vi.fn(() => 1));
    vi.stubGlobal('cancelAnimationFrame', vi.fn());
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});

    const canvas = new EventTarget();
    let epoch = 0;
    let lost = false;
    invalidDeletes = [];
    const create = () => ({ epoch });
    const remove = (handle) => {
        if (!lost && handle.epoch !== epoch) invalidDeletes.push(handle);
    };
    const gl = new Proxy({
        canvas,
        getParameter: () => 16384,
        getExtension: () => null,
        getProgramParameter: vi.fn(() => true),
        getShaderParameter: vi.fn(() => true),
        getProgramInfoLog: vi.fn(() => 'link failure'),
        getShaderInfoLog: vi.fn(() => 'shader detail'),
        getAttribLocation: vi.fn(() => epoch),
        vertexAttribPointer: vi.fn(),
        createBuffer: create,
        createTexture: create,
        createProgram: create,
        createShader: create,
        deleteBuffer: remove,
        deleteTexture: remove,
        deleteProgram: vi.fn(remove),
        deleteShader: vi.fn(remove),
        detachShader: vi.fn(),
        isContextLost: () => lost,
        texImage2D: vi.fn(),
        bufferData: vi.fn(),
        clear: vi.fn(),
        useProgram: vi.fn(),
        drawArrays: vi.fn(),
    }, { get: (target, key) => target[key] ?? (() => {}) });
    canvas.getContext = () => gl;
    shared = new WebGLRenderer(canvas);
    restore = (whileLost) => {
        lost = true;
        canvas.dispatchEvent(new Event('webglcontextlost', { cancelable: true }));
        whileLost?.();
        lost = false;
        epoch++;
        canvas.dispatchEvent(new Event('webglcontextrestored'));
    };
});

afterEach(() => {
    theme?.cleanup();
    theme = null;
    shared.cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
});

describe('shared background canvas restoration', () => {
    it('keeps a single frame when a second layer arrives with frame zero pending', () => {
        requestAnimationFrame.mockReturnValueOnce(0);
        shared.addLayer({ width: 16, height: 16 }, 1);
        shared.addLayer({ width: 32, height: 32 }, 2);
        expect(requestAnimationFrame).toHaveBeenCalledOnce();
        expect(cancelAnimationFrame).not.toHaveBeenCalled();
        expect(shared.animationFrameId).toBe(0);
        shared.enableExternalRenderLoop(true);
        expect(cancelAnimationFrame).toHaveBeenCalledExactlyOnceWith(0);
        expect(shared.animationFrameId).toBeNull();
        shared.renderFrame();
        expect(shared.lastFrameDrawCalls).toBe(2);
        expect(requestAnimationFrame).toHaveBeenCalledOnce();
    });

    it('cancels frame zero on restart and after handle wrap during an active run', () => {
        requestAnimationFrame.mockReturnValueOnce(0).mockReturnValueOnce(3).mockReturnValueOnce(0);
        shared.addLayer({ width: 16, height: 16 }, 0);
        shared.start();
        expect(cancelAnimationFrame).toHaveBeenCalledExactlyOnceWith(0);
        expect(shared.animationFrameId).toBe(3);
        const nextFrame = requestAnimationFrame.mock.calls[1][0];
        nextFrame(50);
        expect(shared.lastFrameDrawCalls).toBe(1);
        expect(shared.animationFrameId).toBe(0);
        shared.cleanup();
        shared.cleanup();
        expect(cancelAnimationFrame.mock.calls).toEqual([[0], [0]]);
        expect(shared.animationFrameId).toBeNull();
    });

    it('releases the trailing resize timer when the surface closes during a resize burst', () => {
        vi.useFakeTimers();
        try {
            window.dispatchEvent(new Event('resize'));
            window.dispatchEvent(new Event('resize'));
            expect(vi.getTimerCount()).toBe(1);
            shared.cleanup();
            expect(vi.getTimerCount()).toBe(0);
        } finally {
            vi.useRealTimers();
        }
    });

    function deferredRenderer() {
        const { canvas } = shared;
        shared.cleanup();
        const getContext = vi.spyOn(canvas, 'getContext');
        shared = new WebGLRenderer(canvas, { deferContext: true });
        return getContext;
    }

    it('can start and leave an independent theme without creating an unused WebGL surface', () => {
        const getContext = deferredRenderer();
        shared.enableExternalRenderLoop(true);
        shared.loadTheme('forest');
        shared.setEffectQuality('High');
        shared.setInternalResolution(800, 480, 'fixed');
        shared.renderFrame();
        shared.stop();
        shared.clearThemeResources();
        shared.cleanup();
        expect(getContext).not.toHaveBeenCalled();
        expect(requestAnimationFrame).not.toHaveBeenCalled();
    });

    it('can prepare ahead of play so a later theme switch never creates its first context', () => {
        const getContext = deferredRenderer();
        shared.prepareForThemes();
        expect(getContext).toHaveBeenCalledOnce();
        shared.prepareForThemes();
        shared.loadTheme('forest');
        shared.loadTheme('wolfhour');
        expect(getContext).toHaveBeenCalledOnce();
        expect(shared.particleSystems).toHaveLength(6);
    });

    it('allocates once for Wolfhour at the requested size and restores its six layers', () => {
        const getContext = deferredRenderer();
        shared.enableExternalRenderLoop(true);
        shared.loadTheme('forest');
        shared.setInternalResolution(800, 480, 'fixed');
        expect(getContext).not.toHaveBeenCalled();
        shared.loadTheme('wolfhour');
        expect([shared.canvas.width, shared.canvas.height]).toEqual([800, 480]);
        const sizes = () => shared.particleSystems.map((system) => system.numParticles);
        expect(sizes()).toEqual([120, 100, 80, 40, 50, 60]);
        restore();
        expect(sizes()).toEqual([120, 100, 80, 40, 50, 60]);
        shared.renderFrame();
        expect(shared.lastFrameDrawCalls).toBe(6);
        shared.loadTheme('forest');
        expect(shared.particleSystems).toEqual([]);
        shared.loadTheme('wolfhour');
        expect(getContext).toHaveBeenCalledOnce();
        expect(invalidDeletes).toEqual([]);
    });

    it.each(['quad', 'particles'])('creates the first context for a custom %s', (kind) => {
        const getContext = deferredRenderer();
        expect(getContext).not.toHaveBeenCalled();
        if (kind === 'quad') shared.addLayer({ width: 20, height: 20 }, 0);
        else shared.addCustomParticles(3, { behavior: 'ambient' });
        shared.renderFrame();
        expect(shared.lastFrameDrawCalls).toBe(1);
        expect(getContext).toHaveBeenCalledOnce();
    });

    it('retries a failed first link without leaving a partial context in use', () => {
        const { gl } = shared;
        const getContext = deferredRenderer();
        gl.getProgramParameter.mockReturnValueOnce(false);
        expect(() => shared.loadTheme('wolfhour')).toThrow(/link failure/);
        expect(shared.particleSystems).toEqual([]);
        shared.loadTheme('wolfhour');
        expect(shared.particleSystems).toHaveLength(6);
        expect(getContext).toHaveBeenCalledTimes(2);
    });

    it('uses the game context to report the active GPU without initializing another', () => {
        const { gl } = shared;
        const getContext = deferredRenderer();
        const report = vi.fn();
        window.electronAPI = { reportActiveGPURenderer: report };
        gl.getExtension = () => ({ UNMASKED_VENDOR_WEBGL: 1, UNMASKED_RENDERER_WEBGL: 2 });
        gl.getParameter = (key) => (key === 1 ? 'Vendor' : 'Device');
        shared.reportActiveRenderer(gl);
        expect(window.activeGPURenderer).toBe('Vendor - Device');
        expect(report).toHaveBeenCalledWith('Vendor - Device');
        expect(getContext).not.toHaveBeenCalled();
    });

    it('keeps post-boot diagnostics optional when GPU details or IPC are unavailable', () => {
        const { gl } = shared;
        const getContext = deferredRenderer();
        const unavailable = () => { throw new Error('device unavailable'); };
        shared.reportActiveRenderer({ getExtension: unavailable });
        window.electronAPI = { reportActiveGPURenderer: unavailable };
        shared.reportActiveRenderer(gl);
        expect(console.warn).toHaveBeenCalledTimes(2);
        expect(getContext).not.toHaveBeenCalled();
    });

    it('ignores a late particle request after disposal instead of recreating the context', () => {
        const getContext = deferredRenderer();
        shared.cleanup();
        shared.loadTheme('wolfhour');
        expect(shared.addCustomParticles(3, { behavior: 'ambient' })).toBeNull();
        shared.addLayer({ width: 20, height: 20 }, 0);
        expect(getContext).not.toHaveBeenCalled();
        expect(shared.particleSystems).toEqual([]);
        expect(shared.texturedQuads).toEqual([]);
    });

    it('validates each linked program once and releases its intermediate shaders', () => {
        const { gl } = shared;
        expect(gl.getShaderParameter).not.toHaveBeenCalled();
        expect(gl.getProgramParameter).toHaveBeenCalledTimes(2);
        expect(gl.getShaderInfoLog).not.toHaveBeenCalled();
        expect(gl.detachShader).toHaveBeenCalledTimes(4);
        expect(gl.deleteShader).toHaveBeenCalledTimes(4);
        expect(gl.deleteProgram).not.toHaveBeenCalled();

        restore();
        expect(gl.getShaderParameter).not.toHaveBeenCalled();
        expect(gl.getProgramParameter).toHaveBeenCalledTimes(4);
        expect(gl.deleteShader).toHaveBeenCalledTimes(8);
        const current = [shared.textureProgram, shared.particleProgram];
        shared.cleanup();
        shared.cleanup();
        expect(gl.deleteProgram.mock.calls.flat()).toEqual(current);
        expect(invalidDeletes).toEqual([]);
    });

    it('reports compiler diagnostics and releases both programs when the second link fails', () => {
        const { gl } = shared;
        gl.getProgramParameter.mockReturnValueOnce(true).mockReturnValueOnce(false);
        gl.deleteShader.mockClear();
        const canvas = { getContext: () => gl };
        expect(() => new WebGLRenderer(canvas)).toThrow(/link failure.*shader detail/s);
        expect(gl.getProgramInfoLog).toHaveBeenCalledOnce();
        expect(gl.getShaderInfoLog).toHaveBeenCalledTimes(2);
        expect(gl.deleteProgram).toHaveBeenCalledTimes(2);
        expect(gl.deleteShader).toHaveBeenCalledTimes(4);
    });

    it('does no GL work for empty Phaser updates and resumes on the first new layer', () => {
        shared.enableExternalRenderLoop(true);
        shared.loadTheme('forest');
        const { gl } = shared;
        gl.clear.mockClear();
        for (let i = 0; i < 120; i++) shared.renderFrame();
        expect(gl.clear).not.toHaveBeenCalled();
        expect(gl.useProgram).not.toHaveBeenCalled();
        expect(shared.lastFrameDrawCalls).toBe(0);

        shared.addLayer({ width: 64, height: 128 }, 1);
        shared.renderFrame();
        expect(gl.drawArrays).toHaveBeenCalledOnce();
        expect(shared.lastFrameDrawCalls).toBe(1);
        expect(requestAnimationFrame).not.toHaveBeenCalled();
        shared.loadTheme('forest');
        const clears = gl.clear.mock.calls.length;
        expect(clears).toBeGreaterThan(1);
        shared.renderFrame();
        expect(gl.clear).toHaveBeenCalledTimes(clears);
        expect(window.activeDrawCalls).toBe(0);
    });

    it('uses only the particle program and shares its attribute locations across all six systems', () => {
        shared.enableExternalRenderLoop(true);
        shared.loadTheme('wolfhour');
        const { gl } = shared;
        for (let i = 0; i < 10; i++) shared.renderFrame();
        expect(gl.drawArrays).toHaveBeenCalledTimes(60);
        expect(gl.useProgram).toHaveBeenCalledTimes(10);
        expect(gl.useProgram).not.toHaveBeenCalledWith(shared.textureProgram);
        expect(gl.getAttribLocation).toHaveBeenCalledTimes(3);
        restore();
        shared.renderFrame();
        expect(gl.getAttribLocation).toHaveBeenCalledTimes(6);
        expect(shared.lastFrameDrawCalls).toBe(6);
        shared.particleSystems.forEach((system) => expect(system.attribLocations.alpha).toBe(1));
    });

    it('binds only the texture program for layers and resolves locations once per restored program', () => {
        shared.enableExternalRenderLoop(true);
        shared.addLayer({ width: 64, height: 128 }, 1);
        shared.addLayer({ width: 16, height: 16 }, 0);
        const { gl } = shared;
        for (let i = 0; i < 10; i++) shared.renderFrame();
        expect(gl.drawArrays).toHaveBeenCalledTimes(20);
        expect(gl.useProgram).toHaveBeenCalledTimes(10);
        expect(gl.useProgram).not.toHaveBeenCalledWith(shared.particleProgram);
        expect(gl.getAttribLocation).toHaveBeenCalledTimes(2);
        restore();
        gl.vertexAttribPointer.mockClear();
        shared.renderFrame();
        expect(gl.getAttribLocation).toHaveBeenCalledTimes(4);
        expect(gl.vertexAttribPointer.mock.calls.map(([location]) => location)).toEqual([1, 1]);
        expect(shared.lastFrameDrawCalls).toBe(2);
    });

    it('reuses unchanged particle buffers through skipped updates, then uploads respawns and restores', () => {
        shared.enableExternalRenderLoop(true);
        shared.qualityConfig = { particleUpdateInterval: 2 };
        const system = shared.addCustomParticles(4, {
            behavior: 'ambient', speed: 1, lifetime: Infinity, minAlpha: 0.1, maxAlpha: 0.8, minSize: 1, maxSize: 4,
        });
        const { gl } = shared;
        const uploads = () => {
            gl.bufferData.mockClear();
            shared.renderFrame();
            expect(shared.lastFrameDrawCalls).toBe(1);
            return gl.bufferData.mock.calls.map(([, data]) => data);
        };
        const all = [system.positions, system.sizes, system.alphas];
        expect(uploads()).toEqual(all);
        expect(uploads()).toEqual([system.positions]);
        expect(uploads()).toEqual([]);
        expect(uploads()).toEqual([system.positions]);
        system.spawnParticle(1);
        expect(uploads()).toEqual(all);
        expect(uploads()).toEqual([system.positions]);
        restore();
        expect(uploads()).toEqual(all);
    });

    const fadingBehaviors = ['firefly', 'spiraling-debris', 'crystal-growth', 'incense-smoke'];
    it.each(fadingBehaviors)('refreshes dynamic alpha on every %s simulation step', (behavior) => {
        shared.enableExternalRenderLoop(true);
        const system = shared.addCustomParticles(4, {
            behavior, speed: 1, lifetime: 200, minAlpha: 0.1, maxAlpha: 0.8, minSize: 1, maxSize: 4,
        });
        system.lifetimes.fill(200);
        shared.renderFrame();
        shared.gl.bufferData.mockClear();
        shared.renderFrame();
        const buffers = shared.gl.bufferData.mock.calls.map(([, data]) => data);
        expect(buffers).toContain(system.alphas);
        expect(buffers).toContain(system.positions);
    });

    it.each([true, false])('clears the last removed system once and wakes on new particles (external %s)', (flag) => {
        shared.enableExternalRenderLoop(flag);
        shared.start();
        expect(requestAnimationFrame).not.toHaveBeenCalled();
        const system = shared.addCustomParticles(4, { behavior: 'ambient' });
        shared.renderFrame();
        expect(shared.gl.drawArrays).toHaveBeenCalledOnce();
        shared.gl.clear.mockClear();
        shared.removeParticleSystem(system);
        expect(shared.gl.clear).toHaveBeenCalledOnce();
        expect(shared.animationFrameId).toBeFalsy();
        expect(shared.lastFrameDrawCalls).toBe(0);
        shared.renderFrame();
        expect(shared.gl.clear).toHaveBeenCalledOnce();
        shared.loadTheme('wolfhour');
        expect(Boolean(shared.animationFrameId)).toBe(!flag);
        shared.renderFrame();
        expect(shared.lastFrameDrawCalls).toBe(6);
        expect(shared.gl.drawArrays).toHaveBeenCalledTimes(7);
    });

    it('does not restart an independent scene or detach its own recovery listener', async () => {
        theme = new IndependentTheme('independent');
        const ownCanvas = new EventTarget();
        theme.createScene = vi.fn(() => theme.setupRendererResilience({ domElement: ownCanvas }));
        await theme.start(shared);
        restore();
        await Promise.resolve();
        expect(theme.createScene).toHaveBeenCalledOnce();
        expect(shared.animationFrameId).toBeFalsy();

        ownCanvas.dispatchEvent(new Event('webglcontextlost', { cancelable: true }));
        ownCanvas.dispatchEvent(new Event('webglcontextrestored'));
        await Promise.resolve();
        expect(theme.createScene).toHaveBeenCalledTimes(2);
    });

    it('lets a parked scene resume without building it again', async () => {
        theme = new IndependentTheme('independent');
        theme.createScene = vi.fn();
        await theme.start(shared);
        theme.pause();
        restore();
        expect(theme.isPaused).toBe(true);
        expect(theme.resume()).toBe(true);
        expect(theme.createScene).toHaveBeenCalledOnce();
    });

    it('keeps particle state and uploads sizes and source canvases to the restored context', () => {
        shared.loadTheme('wolfhour');
        const source = { width: 64, height: 128 };
        shared.addLayer(source, 1);
        const systems = shared.particleSystems.slice();
        expect(systems).toHaveLength(6);
        const quad = shared.texturedQuads[0];
        shared.renderFrame();
        const positions = systems[0].positions.slice();
        const frame = shared.animationFrameId;
        source.width = 128;
        restore();
        expect(shared.particleSystems).toHaveLength(6);
        expect(shared.animationFrameId).toBe(frame);
        expect(shared.particleSystems[0].positions).toEqual(positions);
        systems.forEach((system, i) => {
            expect(shared.particleSystems[i]).toBe(system);
            expect(system.positionBuffer.epoch).toBe(1);
            expect(system.sizeBuffer.epoch).toBe(1);
            expect(system.alphaBuffer.epoch).toBe(1);
            expect(system.sizeBufferDirty).toBe(true);
            expect(system.attribLocations).toBeNull();
        });
        expect(shared.texturedQuads[0]).toBe(quad);
        expect(quad.texture.epoch).toBe(1);
        expect(quad.sourceWidth).toBe(128);
        expect(shared.gl.texImage2D.mock.calls.at(-1).at(-1)).toBe(source);
        shared.renderFrame();
        expect(shared.lastFrameDrawCalls).toBe(7);
        expect(systems[0].attribLocations.size).toBe(1);
        expect(systems[0].sizeBufferDirty).toBe(false);
        restore();
        shared.renderFrame();
        expect(shared.lastFrameDrawCalls).toBe(7);
        expect(invalidDeletes).toEqual([]);
    });

    it('releases a texture when its initial canvas upload fails', () => {
        const { gl } = shared;
        const remove = vi.spyOn(gl, 'deleteTexture');
        gl.texImage2D.mockImplementationOnce(() => { throw new Error('upload'); });
        expect(() => shared.addLayer({ width: 20, height: 20 }, 0)).toThrow('upload');
        expect(remove).toHaveBeenCalledOnce();
        expect(shared.texturedQuads).toEqual([]);
    });

    it('keeps drawing other layers during a failed resize and retries with a full upload', () => {
        const clock = vi.spyOn(performance, 'now').mockReturnValue(100);
        const source = { width: 16, height: 16 };
        shared.addLayer(source, 0);
        shared.addLayer({ width: 10, height: 10 }, 1);
        shared.renderFrame();
        const layer = shared.texturedQuads[0];
        source.width = 32;
        layer.markDirty();
        shared.gl.texImage2D.mockClear().mockImplementationOnce(() => { throw new Error('busy'); });
        shared.renderFrame();
        expect(shared.lastFrameDrawCalls).toBe(2);
        expect(layer.sourceWidth).toBe(16);
        shared.renderFrame();
        expect(shared.gl.texImage2D).toHaveBeenCalledOnce();
        clock.mockReturnValue(1300);
        shared.renderFrame();
        expect(layer.sourceWidth).toBe(32);
        expect(shared.gl.texImage2D).toHaveBeenCalledTimes(2);
        shared.renderFrame();
        expect(shared.gl.texImage2D).toHaveBeenCalledTimes(2);
    });

    it('rebuilds the healthy layers and particles when one source fails during recovery', () => {
        const clock = vi.spyOn(performance, 'now').mockReturnValue(100);
        shared.loadTheme('wolfhour');
        shared.addLayer({ width: 16, height: 16 }, 0);
        shared.addLayer({ width: 16, height: 16 }, 1);
        shared.gl.texImage2D.mockImplementationOnce(() => { throw new Error('transient'); });
        restore();
        expect(shared.texturedQuads[0].texture).toBeNull();
        expect(shared.texturedQuads[1].texture.epoch).toBe(1);
        expect(shared.particleSystems.every((system) => system.sizeBuffer.epoch === 1)).toBe(true);
        shared.renderFrame();
        expect(shared.lastFrameDrawCalls).toBe(7);
        clock.mockReturnValue(1300);
        shared.renderFrame();
        expect(shared.lastFrameDrawCalls).toBe(8);
        expect(shared.texturedQuads[0].texture.epoch).toBe(1);
        shared.clearThemeResources();
        expect(invalidDeletes).toEqual([]);
    });

    it.each(['program', 'shared buffer', 'particle buffer'])('backs off after failed %s recovery', (problem) => {
        const clock = vi.spyOn(performance, 'now').mockReturnValue(100);
        shared.loadTheme('wolfhour');
        shared.addLayer({ width: 16, height: 16 }, 0);
        const particles = shared.particleSystems[0];
        const original = particles.positions.slice();
        const create = shared.gl.createBuffer;
        const allocate = vi.spyOn(shared.gl, 'createBuffer');
        const deletes = vi.spyOn(shared.gl, 'deleteBuffer');
        if (problem === 'program') shared.gl.getProgramParameter.mockReturnValueOnce(false);
        if (problem === 'shared buffer') allocate.mockReturnValueOnce(null);
        if (problem === 'particle buffer') {
            allocate.mockImplementationOnce(create).mockImplementationOnce(create)
                .mockImplementationOnce(create).mockReturnValueOnce(null);
        }
        restore();
        const links = shared.gl.getProgramParameter.mock.calls.length;
        shared.renderFrame();
        expect(shared.lastFrameDrawCalls).toBe(0);
        expect(particles.positions).toEqual(original);
        expect(shared.gl.getProgramParameter).toHaveBeenCalledTimes(links);
        if (problem === 'particle buffer') {
            expect(deletes.mock.calls.filter(([buffer]) => buffer.epoch === 1)).toHaveLength(3);
        }
        clock.mockReturnValue(1300);
        shared.renderFrame();
        expect(shared.particleSystems[0]).toBe(particles);
        expect(particles.sizeBuffer.epoch).toBe(1);
        expect(shared.lastFrameDrawCalls).toBe(7);
        shared.cleanup();
        expect(invalidDeletes).toEqual([]);
    });

    it('can retire during a failed recovery without deleting stale buffers or linking again', () => {
        const clock = vi.spyOn(performance, 'now').mockReturnValue(100);
        shared.loadTheme('wolfhour');
        shared.addLayer({ width: 16, height: 16 }, 0);
        const { gl } = shared;
        gl.getProgramParameter.mockReturnValueOnce(false);
        restore();
        const links = gl.getProgramParameter.mock.calls.length;
        shared.cleanup();
        clock.mockReturnValue(1300);
        shared.renderFrame();
        expect(gl.getProgramParameter).toHaveBeenCalledTimes(links);
        expect(invalidDeletes).toEqual([]);
    });

    it('retains the source of a new layer submitted during context loss', () => {
        const { gl } = shared;
        const create = gl.createTexture;
        const allocate = vi.spyOn(gl, 'createTexture').mockImplementation(() => (
            gl.isContextLost() ? null : create()
        ));
        restore(() => {
            shared.loadTheme('wolfhour');
            shared.addLayer({ width: 18, height: 18 }, 0);
            expect(allocate).not.toHaveBeenCalled();
        });
        shared.renderFrame();
        expect(allocate).toHaveBeenCalledOnce();
        expect(shared.texturedQuads[0].texture.epoch).toBe(1);
        expect(shared.lastFrameDrawCalls).toBe(7);
    });

    it('never sends handles from the lost context to the restored one', () => {
        shared.bufferManager.createBuffer(1, new Float32Array(2));
        restore();
        expect(invalidDeletes).toEqual([]);
        expect(shared.sharedPositionBuffer.epoch).toBe(1);
        expect(shared.sharedTexcoordBuffer.epoch).toBe(1);
        expect(shared.textureProgram.epoch).toBe(1);
        expect(shared.particleProgram.epoch).toBe(1);
    });
});
