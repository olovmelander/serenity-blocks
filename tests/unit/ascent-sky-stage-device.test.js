/**
 * The look-around sky's renderer (src/ui/infinity/ascent/ascent-sky-stage.js) borrows the
 * session's warmed GPU device when one is ready. Making a device of its own held the GPU process
 * for 32-38 ms under the gate of the first tall orb of an Odyssey session
 * (docs/ODYSSEY_PERF_AUDIT_2026-12-09.md §14).
 */
import {
    afterEach, describe, expect, it, vi,
} from 'vitest';
import {
    AscentSkyStage, initAscentSkyRenderer, releaseAscentSkyRenderer,
} from '../../src/ui/infinity/ascent/ascent-sky-stage.js';
import { resetWarmWebGpuDeviceForTests } from '../../src/rendering/webgpu-device-warm.js';

/** A renderer that does to its device what three does: takes its one error handler at init. */
function fakeRenderers({ initFails = false, disposeFails = false } = {}) {
    const made = [];
    /** Each renderer's dispose, kept apart: a renderer let go has every field cleared. */
    const disposals = [];
    const createRenderer = (parameters) => {
        const renderer = {
            parameters,
            threesHandler: () => {},
            backend: { context: { unconfigure: vi.fn() } },
            domElement: {},
            init: vi.fn(async () => {
                if (initFails) throw new Error('no adapter');
                if (parameters.device) parameters.device.onuncapturederror = renderer.threesHandler;
            }),
            dispose: vi.fn(async () => {
                if (disposeFails) throw new Error('dispose failed');
            }),
        };
        made.push(renderer);
        disposals.push(renderer.dispose);
        return renderer;
    };
    return { made, disposals, createRenderer };
}

/** Let a release's dispose and its finally run. */
async function settle() {
    for (let i = 0; i < 6; i += 1) await Promise.resolve(); // eslint-disable-line no-await-in-loop
}

describe('the look-around sky\'s renderer and the session\'s GPU device', () => {
    afterEach(() => {
        vi.unstubAllGlobals();
        vi.restoreAllMocks();
    });

    it('runs on the warmed device, and hands the device\'s error handler back to who had it', async () => {
        vi.stubGlobal('window', { location: { search: '' } });
        const mapsHandler = () => {};
        const device = { onuncapturederror: mapsHandler };
        const warmDevice = vi.fn(() => device);
        const { made, createRenderer } = fakeRenderers();

        const renderer = await initAscentSkyRenderer(false, { warmDevice, createRenderer });

        expect(warmDevice).toHaveBeenCalledOnce();
        expect(renderer).toBe(made[0]);
        expect(renderer.parameters).toEqual({
            device, antialias: false, alpha: true, forceWebGL: false,
        });
        expect(renderer.init).toHaveBeenCalledOnce();
        expect(device.onuncapturederror).toBe(mapsHandler);
    });

    it('keeps three\'s handler when no renderer ran on the device before', async () => {
        vi.stubGlobal('window', { location: { search: '' } });
        const device = { onuncapturederror: null };
        const { made, createRenderer } = fakeRenderers();
        await initAscentSkyRenderer(false, { warmDevice: () => device, createRenderer });
        expect(device.onuncapturederror).toBe(made[0].threesHandler);
    });

    it('lets three request its own device when no warmed one is ready', async () => {
        vi.stubGlobal('window', { location: { search: '' } });
        const { made, createRenderer } = fakeRenderers();
        await initAscentSkyRenderer(false, { warmDevice: () => null, createRenderer });
        expect(made[0].parameters).toEqual({ antialias: false, alpha: true, forceWebGL: false });
    });

    it('never asks for the session\'s device itself: it reads the one that is ready', async () => {
        vi.stubGlobal('window', { location: { search: '' } });
        const requestAdapter = vi.fn(async () => null);
        vi.stubGlobal('navigator', { gpu: { requestAdapter } });
        resetWarmWebGpuDeviceForTests();
        const { made, createRenderer } = fakeRenderers();
        await initAscentSkyRenderer(false, { createRenderer });
        expect(requestAdapter).not.toHaveBeenCalled();
        expect(made[0].parameters).toEqual({ antialias: false, alpha: true, forceWebGL: false });
    });

    it('asks for no device on the WebGL2 backend', async () => {
        vi.stubGlobal('window', { location: { search: '' } });
        const warmDevice = vi.fn(() => ({}));
        const { made, createRenderer } = fakeRenderers();
        await initAscentSkyRenderer(true, { warmDevice, createRenderer });
        expect(warmDevice).not.toHaveBeenCalled();
        expect(made[0].parameters).toEqual({ antialias: false, alpha: true, forceWebGL: true });
    });

    it('rolled back, makes its own device as before', async () => {
        vi.stubGlobal('window', { location: { search: '?lookSkySharedDevice=0' } });
        const warmDevice = vi.fn(() => ({}));
        const { made, createRenderer } = fakeRenderers();
        await initAscentSkyRenderer(false, { warmDevice, createRenderer });
        expect(warmDevice).not.toHaveBeenCalled();
        expect(made[0].parameters).toEqual({ antialias: false, alpha: true, forceWebGL: false });
    });

    it('lets a renderer that fails to start go, and passes the failure on', async () => {
        vi.stubGlobal('window', { location: { search: '' } });
        const device = { onuncapturederror: null };
        const { made, disposals, createRenderer } = fakeRenderers({ initFails: true });
        await expect(initAscentSkyRenderer(false, { warmDevice: () => device, createRenderer }))
            .rejects.toThrow('no adapter');
        await settle();
        expect(disposals[0]).toHaveBeenCalledOnce();
        expect(made[0].backend).toBeNull(); // cut loose: the device's lost promise holds a husk
    });

    it('disposes a renderer, then cuts it loose from the device, also when the dispose fails', async () => {
        vi.spyOn(console, 'warn').mockImplementation(() => {});
        for (const disposeFails of [false, true]) {
            const { createRenderer } = fakeRenderers({ disposeFails });
            const renderer = createRenderer({});
            const { dispose } = renderer;
            const { unconfigure } = renderer.backend.context;
            // eslint-disable-next-line no-await-in-loop
            await releaseAscentSkyRenderer(renderer);
            expect(dispose).toHaveBeenCalledOnce();
            expect(unconfigure).toHaveBeenCalledOnce();
            expect(renderer.backend).toBeNull();
            expect(renderer.parameters).toBeNull();
            // The device can still be lost or raise an error later: answered with nothing.
            expect(() => renderer.onDeviceLost({})).not.toThrow();
            expect(() => renderer.onError({})).not.toThrow();
        }
        await expect(releaseAscentSkyRenderer(null)).resolves.toBeUndefined();
    });
});

describe('Infinity sky device loss subscriptions', () => {
    function attach(device) {
        const canvas = Object.assign(new EventTarget(), { remove: vi.fn() });
        const dispose = vi.fn().mockResolvedValue(undefined);
        const stage = new AscentSkyStage();
        const render = { domElement: canvas, backend: { device }, dispose };
        stage.renderer = render;
        stage._useCss = vi.fn();
        stage._watchRenderer(render);
        return { stage, canvas, dispose };
    }

    it('shares one loss reaction across visits and retires only live owners on loss', async () => {
        const loss = Promise.withResolvers();
        const then = vi.spyOn(loss.promise, 'then');
        const device = { lost: loss.promise };
        for (let i = 0; i < 50; i++) {
            const { stage } = attach(device);
            stage.dispose();
            expect(stage._unsubscribeLoss).toBeNull();
        }
        const first = attach(device);
        const second = attach(device);
        expect(then).toHaveBeenCalledOnce();
        loss.resolve({ reason: 'unknown' });
        await settle();
        for (const { stage, dispose, canvas } of [first, second]) {
            expect(dispose).toHaveBeenCalledOnce();
            expect(canvas.remove).toHaveBeenCalledOnce();
            expect(stage.renderer).toBeNull();
            expect(stage._useCss).toHaveBeenCalledOnce();
            expect(stage._unsubscribeLoss).toBeNull();
            stage.dispose();
        }
        then.mockRestore();
    });

    it('still receives loss if a sky finishes initialization after the shared device failed', async () => {
        const device = { lost: Promise.resolve({ reason: 'unknown' }) };
        const first = attach(device);
        await settle();
        const late = attach(device);
        await settle();
        expect(first.stage._useCss).toHaveBeenCalledOnce();
        expect(late.stage._useCss).toHaveBeenCalledOnce();
        first.stage.dispose();
        late.stage.dispose();
    });

    it('detaches a stopped WebGL canvas and handles loss once on the current one', async () => {
        const first = attach(null);
        first.stage.dispose();
        const active = attach(null);
        const event = () => new Event('webglcontextlost', { cancelable: true });
        expect(first.canvas.dispatchEvent(event())).toBe(true);
        expect(active.canvas.dispatchEvent(event())).toBe(false);
        expect(active.canvas.dispatchEvent(event())).toBe(true);
        await settle();
        expect(first.stage._useCss).not.toHaveBeenCalled();
        expect(active.stage._useCss).toHaveBeenCalledOnce();
        expect(active.dispose).toHaveBeenCalledOnce();
        active.stage.dispose();
    });
});
