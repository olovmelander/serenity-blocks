// @ts-check

/**
 * @fileoverview A shared, warmed `GPUDevice` (plan item 2.5).
 *
 * WHY. `WebGPURenderer.init()` is ~97 % `navigator.gpu.requestAdapter()` +
 * `adapter.requestDevice()` — 300–430 ms of the Odyssey startup's `renderer` bucket, and the same
 * wait before any WebGPU theme's first frame. None of it depends on the mode, the scene or the
 * settings, so it can happen while the player is still looking at the menu. r188 takes an injected
 * device (`WebGPUBackend.init`: `if (parameters.device === undefined) { …requestAdapter… } else
 * { device = parameters.device }`), and only destroys the device it created itself
 * (`dispose()` guards on `parameters.device === undefined`) — so the caller owns an injected one,
 * which is exactly what lets it outlive a board and be reused on re-entry.
 *
 * The descriptor MUST match what three would have asked for, or the renderer gets a different
 * device than the code expects: `featureLevel: 'compatibility'`, the backend features the
 * adapter supports (`core-features-and-limits` is what decides
 * `compatibilityMode`, i.e. whether MSAA is available), and the same `powerPreference`.
 *
 * A lost device drops out of the cache so the next caller requests a fresh one.
 */

import { browserGPU } from './webgpu-access.js';
import { threeFeatureList } from './webgpu-device-features.js';

/** @typedef {import('./webgpu-access.js').WarmDevice} WarmDevice */
/** @typedef {{ promise: Promise<WarmDevice | null>, device: WarmDevice | null, powerPreference: string, ms: number }} WarmEntry */
/** @type {WarmEntry | null} */
let warmed = null;

/**
 * Start (or join) a device request. Safe to call before anything else exists; resolves to null
 * when WebGPU is unavailable or the request fails, so callers can always fall back to letting
 * three request its own.
 * @param {{powerPreference?: 'high-performance'|'low-power'}} [options]
 * @returns {Promise<WarmDevice | null>}
 */
export function warmWebGpuDevice({ powerPreference = 'high-performance' } = {}) {
    const gpu = browserGPU();
    if (!gpu) return Promise.resolve(null);
    // A device is requested for ONE power preference; a caller that wants the other one gets its
    // own (the low-power lane is a diagnostic flag, not a shipping path).
    if (warmed && warmed.powerPreference !== powerPreference) return Promise.resolve(null);
    if (warmed) return warmed.promise;

    const startedAt = typeof performance !== 'undefined' ? performance.now() : 0;
    /** @type {WarmEntry} */
    const entry = {
        promise: null, device: null, powerPreference, ms: 0,
    };
    entry.promise = (async () => {
        const adapter = await gpu.requestAdapter({
            powerPreference,
            featureLevel: 'compatibility',
            xrCompatible: false,
        });
        if (!adapter) return null;
        const device = await adapter.requestDevice({ requiredFeatures: threeFeatureList(adapter) });
        device.lost?.then(() => {
            // The loss promise may settle before we publish the device.
            if (warmed === entry) warmed = null;
        });
        return device;
    })().then((device) => {
        if (warmed !== entry) return null;
        if (!device) {
            warmed = null; // no adapter this time, let a later visit try again
            return null;
        }
        entry.device = device;
        entry.ms = Math.round((typeof performance !== 'undefined' ? performance.now() : 0) - startedAt);
        return device;
    }).catch((error) => {
        console.warn('[gpu] device warm failed; the renderer will request its own:', error?.message || error);
        if (warmed === entry) warmed = null;
        return null;
    });

    warmed = entry;
    return entry.promise;
}

/**
 * The warmed device if one is ready, else null — never waits.
 * @param {{powerPreference?: string}} [options]
 * @returns {WarmDevice | null}
 */
export function getWarmWebGpuDevice({ powerPreference = 'high-performance' } = {}) {
    if (!warmed || warmed.powerPreference !== powerPreference) return null;
    return warmed.device;
}

/** How long the warm took, for the startup trace. */
export function warmWebGpuDeviceMs() {
    return warmed?.ms ?? null;
}

/**
 * Let go of a disposed renderer that ran on the warm device. three hooks every renderer to its
 * device's `lost` promise (WebGPUBackend.init: `device.lost.then(() => renderer.onDeviceLost())`)
 * and can never unhook it. The warm device is never destroyed, so its promise never settles, and
 * the callback kept every disposed renderer alive with its canvas context (swap chain) and render
 * targets: about 70 MB of VRAM per Odyssey visit, measured. Once the renderer is disposed, its
 * canvas is unconfigured and every reference it holds is cut, so the callback keeps only a husk.
 * @param {{
 *   backend?: { context?: { unconfigure?: () => void } },
 *   onDeviceLost?: () => void, onError?: () => void
 * } | null | undefined} renderer a disposed WebGPURenderer
 */
export function releaseDisposedRenderer(renderer) {
    if (!renderer) return;
    try {
        renderer.backend?.context?.unconfigure?.();
    } catch { /* already unconfigured or never configured */ }
    for (const key of Object.keys(renderer)) {
        try {
            renderer[key] = null;
        } catch { /* a read-only field: leave it */ }
    }
    // The device can still be lost later, or raise an error: answer with nothing.
    renderer.onDeviceLost = () => {};
    renderer.onError = () => {};
}

/** Test hook: forget the cache (does not destroy the device). */
export function resetWarmWebGpuDeviceForTests() {
    warmed = null;
}
