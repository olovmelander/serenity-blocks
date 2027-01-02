// @ts-check
import {
    afterEach, beforeEach, describe, expect, it, vi,
} from 'vitest';
import { readFileSync } from 'node:fs';
import { GPUFeatureName } from 'three/src/renderers/webgpu/utils/WebGPUConstants.js';
import {
    THREE_GPU_FEATURES,
    getThemeDeviceSpareStats,
    holdThemeDeviceSpare,
    injectSpareThemeDevice,
    primeThemeDevice,
    resetThemeDeviceSpareForTests,
} from '../../src/rendering/theme-device-spare.js';
import {
    getWarmWebGpuDevice, resetWarmWebGpuDeviceForTests, warmWebGpuDevice,
} from '../../src/rendering/webgpu-device-warm.js';

/** A fake adapter/device pair: requestDevice records its descriptor; destroy() marks the device. */
function installFakeGpu() {
    const devices = [];
    const adapter = {
        features: new Set(['core-features-and-limits', 'timestamp-query', 'shader-f16', 'not-a-three-feature']),
        requestDevice: vi.fn(async (desc) => {
            let resolveLost;
            const device = {
                desc,
                destroyed: false,
                lost: new Promise((r) => { resolveLost = r; }),
                destroy() { this.destroyed = true; resolveLost({ reason: 'destroyed' }); },
            };
            devices.push(device);
            return device;
        }),
    };
    const gpu = { requestAdapter: vi.fn(async () => adapter) };
    vi.stubGlobal('navigator', { gpu });
    return { gpu, adapter, devices };
}

/** A WebGPURenderer-shaped object before init(). */
function fakeRenderer({ webgpu = true, params = {} } = {}) {
    const renderer = {
        _initialized: false,
        // The WebGPUBackend constructor defaults requiredLimits to {}.
        backend: { isWebGPUBackend: webgpu, parameters: { powerPreference: 'high-performance', requiredLimits: {}, ...params } },
        disposed: 0,
        dispose() { this.disposed += 1; return Promise.resolve(); },
    };
    return renderer;
}

describe('theme device spare', () => {
    beforeEach(() => { resetThemeDeviceSpareForTests(); });
    afterEach(() => {
        resetThemeDeviceSpareForTests();
        vi.unstubAllGlobals();
        vi.useRealTimers();
    });

    it('relies on the installed WebGPUBackend injection and disposal contract', () => {
        const src = readFileSync(new URL('../../node_modules/three/src/renderers/webgpu/WebGPUBackend.js', import.meta.url), 'utf8');
        // init uses an injected device instead of requesting one…
        expect(src).toContain('if ( parameters.device === undefined ) {');
        expect(src).toContain('device = parameters.device;');
        // …limits default to an empty object (the injection guard reads that as "no limits")…
        expect(src).toContain('this.parameters.requiredLimits = ( parameters.requiredLimits === undefined ) ? {} : parameters.requiredLimits;');
        // …and dispose leaves an injected device alone (the renderer's wrapped dispose destroys it).
        expect(src).toMatch(/if \( this\.parameters\.device === undefined && this\.device !== null \)/);
    });

    it('asks for exactly the features the installed backend would ask for', () => {
        expect([...THREE_GPU_FEATURES].sort()).toEqual(Object.values(GPUFeatureName).sort());
    });

    it('hands a primed device to a renderer, which destroys it on dispose', async () => {
        const { gpu, devices } = installFakeGpu();
        await primeThemeDevice();
        expect(gpu.requestAdapter).toHaveBeenCalledWith({
            powerPreference: 'high-performance', featureLevel: 'compatibility', xrCompatible: false,
        });
        expect(devices[0].desc.requiredFeatures.sort()).toEqual(['core-features-and-limits', 'shader-f16', 'timestamp-query']);

        const renderer = fakeRenderer();
        expect(await injectSpareThemeDevice(renderer)).toBe(true);
        expect(renderer.backend.parameters.device).toBe(devices[0]);
        expect(devices[0].destroyed).toBe(false);
        await renderer.dispose();
        await Promise.resolve();
        expect(renderer.disposed).toBe(1);
        expect(devices[0].destroyed).toBe(true);
        expect(getThemeDeviceSpareStats()).toMatchObject({ handedOut: 1, destroyed: 1 });
    });

    it.each(['hold', 'device', 'backend', 'limits', 'initializing', 'initialized', 'preference'])(
        'retains a pending spare when the target changes before handoff (%s)',
        async (change) => {
            vi.useFakeTimers();
            const { devices } = installFakeGpu();
            const request = primeThemeDevice();
            const renderer = fakeRenderer();
            const originalDispose = renderer.dispose;
            const params = renderer.backend.parameters;
            const borrowed = { destroy: vi.fn() };
            const pending = injectSpareThemeDevice(renderer);
            if (change === 'hold') holdThemeDeviceSpare(true);
            if (change === 'device') params.device = borrowed;
            if (change === 'backend') renderer.backend = fakeRenderer().backend;
            if (change === 'limits') params.requiredLimits.maxBindGroups = 8;
            if (change === 'initializing') renderer._initPromise = Promise.resolve();
            if (change === 'initialized') renderer._initialized = true;
            if (change === 'preference') params.powerPreference = 'low-power';

            expect(await pending).toBe(false);
            expect(await request).toBe(devices[0]);
            expect(renderer.dispose).toBe(originalDispose);
            expect(params.device).toBe(change === 'device' ? borrowed : undefined);
            expect(getThemeDeviceSpareStats()).toMatchObject({ held: true, handedOut: 0 });
            expect(vi.getTimerCount()).toBe(0);
            holdThemeDeviceSpare(false);
            const next = fakeRenderer();
            expect(await injectSpareThemeDevice(next)).toBe(true);
            await next.dispose();
            expect(devices[0].destroyed).toBe(true);
            expect(borrowed.destroy).not.toHaveBeenCalled();
        },
    );

    it('keeps a late device available after the renderer stops waiting', async () => {
        vi.useFakeTimers();
        const { gpu, adapter, devices } = installFakeGpu();
        const gate = Promise.withResolvers();
        gpu.requestAdapter.mockReturnValueOnce(gate.promise);
        const request = primeThemeDevice();
        const first = fakeRenderer();
        const pending = injectSpareThemeDevice(first);
        await vi.advanceTimersByTimeAsync(1500);
        expect(await pending).toBe(false);
        gate.resolve(adapter);
        await request;
        expect(first.backend.parameters.device).toBeUndefined();
        const next = fakeRenderer();
        expect(await injectSpareThemeDevice(next)).toBe(true);
        expect(next.backend.parameters.device).toBe(devices[0]);
        await next.dispose();
    });

    it('leaves no deadline timers after racing 100 waiters for one pending spare', async () => {
        vi.useFakeTimers();
        const { devices } = installFakeGpu();
        holdThemeDeviceSpare(true, { handOut: true });
        primeThemeDevice();
        const targets = Array.from({ length: 100 }, () => fakeRenderer());
        const results = await Promise.all(targets.map((target) => injectSpareThemeDevice(target)));
        expect(results.filter(Boolean)).toHaveLength(1);
        expect(vi.getTimerCount()).toBe(0);
        await Promise.all(targets.map((target) => target.dispose()));
        expect(devices).toHaveLength(1);
        expect(getThemeDeviceSpareStats()).toMatchObject({ handedOut: 1, destroyed: 1 });
    });

    it('releases the injected device once, after a pending r188 disposal settles', async () => {
        const { devices } = installFakeGpu();
        await primeThemeDevice();
        const gate = Promise.withResolvers();
        const renderer = fakeRenderer();
        const drain = vi.fn(() => gate.promise);
        renderer.dispose = drain;
        expect(await injectSpareThemeDevice(renderer)).toBe(true);
        const first = renderer.dispose();
        const second = renderer.dispose();
        expect(devices[0].destroyed).toBe(false);
        gate.resolve();
        await Promise.all([first, second]);
        expect(drain).toHaveBeenCalledTimes(1);
        expect(second).toBe(first);
        expect(devices[0].destroyed).toBe(true);
        expect(getThemeDeviceSpareStats()).toMatchObject({ handedOut: 1, destroyed: 1 });
    });

    it('reports a rejected disposal through the caller without a second, unhandled rejection', async () => {
        const { devices } = installFakeGpu();
        await primeThemeDevice();
        const error = new Error('device lost during disposal');
        const renderer = fakeRenderer();
        renderer.dispose = async () => { throw error; };
        expect(await injectSpareThemeDevice(renderer)).toBe(true);
        const completion = renderer.dispose();
        await expect(completion).rejects.toBe(error);
        expect(devices[0].destroyed).toBe(true);
        const repeat = renderer.dispose();
        await expect(repeat).rejects.toBe(error);
        expect(repeat).toBe(completion);
        expect(getThemeDeviceSpareStats().destroyed).toBe(1);
    });

    it('releases the device even if a disposal hook throws before returning a promise', async () => {
        const { devices } = installFakeGpu();
        await primeThemeDevice();
        const error = new Error('disposal hook failed');
        const renderer = fakeRenderer();
        renderer.dispose = () => { throw error; };
        expect(await injectSpareThemeDevice(renderer)).toBe(true);
        expect(() => renderer.dispose()).toThrow(error);
        expect(devices[0].destroyed).toBe(true);
        expect(getThemeDeviceSpareStats().destroyed).toBe(1);
    });

    it('gives each spare to one renderer only, and refills later', async () => {
        vi.useFakeTimers();
        const { devices } = installFakeGpu();
        await primeThemeDevice();
        const a = fakeRenderer();
        const b = fakeRenderer();
        expect(await injectSpareThemeDevice(a)).toBe(true);
        expect(await injectSpareThemeDevice(b)).toBe(false);
        expect(b.backend.parameters.device).toBeUndefined();
        expect(devices).toHaveLength(1);
        await vi.advanceTimersByTimeAsync(5000);
        expect(devices).toHaveLength(2);
        expect(getThemeDeviceSpareStats().held).toBe(true);
    });

    it('hands nothing out and asks for nothing while on hold, and keeps the spare it holds', async () => {
        vi.useFakeTimers();
        const { devices } = installFakeGpu();
        await primeThemeDevice();
        holdThemeDeviceSpare(true);
        const orb = fakeRenderer();
        expect(await injectSpareThemeDevice(orb)).toBe(false);
        expect(orb.backend.parameters.device).toBeUndefined();
        await vi.advanceTimersByTimeAsync(10000);
        expect(devices).toHaveLength(1);
        expect(getThemeDeviceSpareStats()).toMatchObject({
            handedOut: 0, missed: 0, held: true, onHold: true,
        });
        holdThemeDeviceSpare(false);
        const menu = fakeRenderer();
        expect(await injectSpareThemeDevice(menu)).toBe(true);
        expect(menu.backend.parameters.device).toBe(devices[0]);
    });

    it('drops a refill still pending when the hold begins, and refills after it ends', async () => {
        vi.useFakeTimers();
        const { devices } = installFakeGpu();
        await primeThemeDevice();
        expect(await injectSpareThemeDevice(fakeRenderer())).toBe(true); // a refill is now pending
        holdThemeDeviceSpare(true);
        await vi.advanceTimersByTimeAsync(10000);
        expect(devices).toHaveLength(1);
        holdThemeDeviceSpare(false);
        await vi.advanceTimersByTimeAsync(5000);
        expect(devices).toHaveLength(2);
        expect(getThemeDeviceSpareStats()).toMatchObject({ held: true, onHold: false });
    });

    it('on a hold that hands out, gives the spare away, asks for no refill, and lets the holder ask', async () => {
        vi.useFakeTimers();
        const { devices } = installFakeGpu();
        await primeThemeDevice();
        holdThemeDeviceSpare(true, { handOut: true });
        expect(getThemeDeviceSpareStats()).toMatchObject({ onHold: true, holdHandsOut: true });
        const first = fakeRenderer();
        expect(await injectSpareThemeDevice(first)).toBe(true);
        expect(first.backend.parameters.device).toBe(devices[0]);
        await vi.advanceTimersByTimeAsync(10000); // no refill on a timer
        expect(devices).toHaveLength(1);
        // No spare: this theme makes its own device, and still nothing is requested.
        const second = fakeRenderer();
        expect(await injectSpareThemeDevice(second)).toBe(false);
        expect(second.backend.parameters.device).toBeUndefined();
        await vi.advanceTimersByTimeAsync(10000);
        expect(devices).toHaveLength(1);
        // The holder asks: the next theme start gets that one, pending or landed.
        primeThemeDevice();
        expect(getThemeDeviceSpareStats().pending).toBe(true);
        const third = fakeRenderer();
        expect(await injectSpareThemeDevice(third)).toBe(true);
        expect(third.backend.parameters.device).toBe(devices[1]);
        expect(getThemeDeviceSpareStats()).toMatchObject({
            handedOut: 2, missed: 1, held: false, pending: false,
        });
        // The device handed out is destroyed with its renderer, as off the hold.
        await first.dispose();
        expect(devices[0].destroyed).toBe(true);
    });

    it('asks for a spare like the last theme start\'s when the holder names no power preference', async () => {
        const { gpu } = installFakeGpu();
        holdThemeDeviceSpare(true, { handOut: true });
        expect(await injectSpareThemeDevice(fakeRenderer({ params: { powerPreference: 'low-power' } }))).toBe(false);
        await primeThemeDevice();
        expect(gpu.requestAdapter).toHaveBeenLastCalledWith(expect.objectContaining({ powerPreference: 'low-power' }));
        expect(await injectSpareThemeDevice(fakeRenderer({ params: { powerPreference: 'low-power' } }))).toBe(true);
    });

    it('a plain hold after a handing-out one hands nothing out', async () => {
        installFakeGpu();
        await primeThemeDevice();
        holdThemeDeviceSpare(true, { handOut: true });
        holdThemeDeviceSpare(true);
        expect(getThemeDeviceSpareStats()).toMatchObject({ onHold: true, holdHandsOut: false });
        expect(await injectSpareThemeDevice(fakeRenderer())).toBe(false);
        holdThemeDeviceSpare(false);
        expect(getThemeDeviceSpareStats().holdHandsOut).toBe(false);
    });

    it('leaves WebGL backends, renderers with their own device or limits, and initialised renderers alone', async () => {
        installFakeGpu();
        await primeThemeDevice();
        expect(await injectSpareThemeDevice(fakeRenderer({ webgpu: false }))).toBe(false);
        expect(await injectSpareThemeDevice(fakeRenderer({ params: { device: {} } }))).toBe(false);
        expect(await injectSpareThemeDevice(fakeRenderer({ params: { requiredLimits: { maxBindGroups: 8 } } }))).toBe(false);
        const initialised = fakeRenderer();
        initialised._initialized = true;
        expect(await injectSpareThemeDevice(initialised)).toBe(false);
        expect(getThemeDeviceSpareStats()).toMatchObject({ handedOut: 0, held: true });
    });

    it('is a no-op without WebGPU', async () => {
        vi.stubGlobal('navigator', {});
        expect(primeThemeDevice()).toBeNull();
        expect(await injectSpareThemeDevice(fakeRenderer())).toBe(false);
    });

    it('drops a spare that is lost while held', async () => {
        const { devices } = installFakeGpu();
        await primeThemeDevice();
        devices[0].destroy();
        await Promise.resolve();
        await Promise.resolve();
        expect(getThemeDeviceSpareStats().held).toBe(false);
        expect(await injectSpareThemeDevice(fakeRenderer())).toBe(false);
    });
});

describe('r188 device warm-up', () => {
    afterEach(() => {
        resetThemeDeviceSpareForTests();
        resetWarmWebGpuDeviceForTests();
        vi.unstubAllGlobals();
    });

    it('matches the backend feature list for both the shared device and the theme spare', async () => {
        const { gpu, devices } = installFakeGpu();
        const ready = warmWebGpuDevice();
        expect(warmWebGpuDevice()).toBe(ready);
        expect(await ready).toBe(devices[0]);
        expect(getWarmWebGpuDevice()).toBe(devices[0]);
        expect(gpu.requestAdapter).toHaveBeenCalledOnce();
        expect(await primeThemeDevice()).toBe(devices[1]);
        expect(devices[0].desc.requiredFeatures).toEqual(devices[1].desc.requiredFeatures);
        expect(devices[0].desc.requiredFeatures).not.toContain('not-a-three-feature');
    });

    it.each(['shared', 'spare'])('can retry the %s request when browser access is restored', async (kind) => {
        vi.stubGlobal('navigator', { get gpu() { throw new DOMException('Denied', 'SecurityError'); } });
        const request = kind === 'shared' ? warmWebGpuDevice : primeThemeDevice;
        expect(await request()).toBeNull();
        const { gpu, devices } = installFakeGpu();
        expect(await request()).toBe(devices[0]);
        expect(gpu.requestAdapter).toHaveBeenCalledOnce();
    });

    it('retries an unavailable adapter on the next visit, with no background retries', async () => {
        const { gpu, devices } = installFakeGpu();
        gpu.requestAdapter.mockResolvedValueOnce(null);
        expect(await warmWebGpuDevice()).toBeNull();
        expect(getWarmWebGpuDevice()).toBeNull();
        expect(gpu.requestAdapter).toHaveBeenCalledOnce();
        const retried = await warmWebGpuDevice();
        expect(gpu.requestAdapter).toHaveBeenCalledTimes(2);
        expect(retried).toBe(devices[0]);
        expect(getWarmWebGpuDevice()).toBe(retried);
    });

    it('evicts the shared device even if it is lost before publication', async () => {
        const { adapter, gpu, devices } = installFakeGpu();
        adapter.requestDevice.mockResolvedValueOnce({ lost: Promise.resolve({ reason: 'unknown' }) });
        expect(await warmWebGpuDevice()).toBeNull();
        expect(getWarmWebGpuDevice()).toBeNull();
        const retried = await warmWebGpuDevice();
        expect(gpu.requestAdapter).toHaveBeenCalledTimes(2);
        expect(retried).toBe(devices[0]);
        expect(getWarmWebGpuDevice()).toBe(retried);
    });

    it('does not inject an already lost spare and primes a healthy replacement', async () => {
        const { adapter, devices } = installFakeGpu();
        adapter.requestDevice.mockResolvedValueOnce({ lost: Promise.resolve({ reason: 'unknown' }) });
        expect(await primeThemeDevice()).toBeNull();
        expect(getThemeDeviceSpareStats()).toMatchObject({ held: false, pending: false, lost: 1 });
        const renderer = fakeRenderer();
        expect(await primeThemeDevice()).toBe(devices[0]);
        expect(await injectSpareThemeDevice(renderer)).toBe(true);
        expect(renderer.backend.parameters.device).toBe(devices[0]);
        await renderer.dispose();
        expect(getThemeDeviceSpareStats()).toMatchObject({ lost: 1, handedOut: 1, destroyed: 1 });
    });

    it('forgets a subsequently lost shared device without mixing power preferences', async () => {
        const { gpu } = installFakeGpu();
        const first = await warmWebGpuDevice();
        expect(await warmWebGpuDevice({ powerPreference: 'low-power' })).toBeNull();
        expect(getWarmWebGpuDevice()).toBe(first);
        first.destroy();
        await first.lost;
        expect(getWarmWebGpuDevice()).toBeNull();
        const next = await warmWebGpuDevice({ powerPreference: 'low-power' });
        expect(next).not.toBe(first);
        expect(getWarmWebGpuDevice({ powerPreference: 'low-power' })).toBe(next);
        expect(gpu.requestAdapter).toHaveBeenCalledTimes(2);
    });
});
