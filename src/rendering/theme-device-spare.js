// @ts-check
/**
 * A spare GPUDevice for the next theme start.
 *
 * WHY. Every theme builds its own WebGPURenderer, and `renderer.init()` starts with
 * `navigator.gpu.requestAdapter()` + `adapter.requestDevice()`: 150-500 ms on the critical path of
 * every theme opening, before the theme can upload or draw anything (2026-10-27 fleet bench on an
 * RTX 5080 laptop: adapter 107-230 ms, device 33-287 ms). None of it depends on the theme, so the
 * device can be asked for while the player is still looking at the previous theme.
 *
 * WHAT. One device is requested ahead of time with the descriptor three would have used
 * (WebGPUBackend.init, r188: `powerPreference`, `featureLevel: 'compatibility'`, every supported
 * feature, no limits). `injectSpareThemeDevice(renderer)` hands it to a renderer that has not been
 * initialised yet, through the backend's `parameters.device` (the documented injection seam: init
 * uses `parameters.device` when it is set). Ownership does not change: the renderer that takes the
 * device is its only user, and its `dispose()` destroys it afterwards, as three destroys a device it
 * created itself (WebGPUBackend.dispose guards on `parameters.device === undefined`). So a theme
 * still gets a fresh device per start and frees everything with it; only the wait moves earlier.
 * A refill is requested a few seconds after each hand-over, so it never competes with the
 * incoming theme's own GPU work.
 *
 * ON HOLD IN ODYSSEY. Making a device holds the browser's GPU process for about 33 ms, and every
 * canvas's frames with it. In Odyssey the refill landed one to two seconds into an orb's play: one
 * hitch of 26-43 ms in 16 of 16 first visits (docs/ODYSSEY_PERF_AUDIT_2026-12-09.md §6). An orb's
 * theme starts under the entry's gate, where the device's own wait costs nothing that could be
 * measured, so Odyssey puts the spare on hold while it is the active mode
 * (`holdThemeDeviceSpare`): nothing is handed out, nothing is requested, and a refill still
 * pending is dropped. A spare already held stays for the next theme start after the hold.
 *
 * A HOLD THAT STILL HANDS OUT (`holdThemeDeviceSpare(true, { handOut: true })`). The wait cost
 * nothing, but the device was still made under the gate, and the gate's passage stops for as long
 * as it takes (35-39 ms in every entry, traced 2026-12-10). With this hold nothing is requested on
 * a timer, a spare that is held or on its way is handed out, and no refill follows: the holder
 * asks for the next one itself (`primeThemeDevice`) at a moment it chooses. Odyssey asks while
 * the map rests (ui/odyssey/odyssey-resting-device.js).
 *
 * Not for the shared warm device (webgpu-device-warm.js, Odyssey), which is never destroyed.
 * Rollback: ?themeDeviceSpare=0 (or localStorage serenity.themeDeviceSpare=0).
 */
import { readFlag } from '../core/flags.js';

/** Wait after a hand-over before requesting the next spare (the incoming theme compiles meanwhile). */
const REFILL_DELAY_MS = 4000;
/** A spare still being requested is worth waiting for this long (it started earlier than a new one). */
const PENDING_WAIT_MS = 1500;

// The project carries no WebGPU type definitions: devices and adapters are typed `any` here.
/** @typedef {{ promise: Promise<any>, device: any, powerPreference: string }} Spare */

/** @type {?Spare} */
let spare = null;
let refillTimer = null;
/** While true nothing is requested on a timer, and nothing handed out either unless holdHandsOut. */
let onHold = false;
/** A hold whose holder asks for spares itself: one that is held or on its way is handed out. */
let holdHandsOut = false;
let lastPowerPreference = 'high-performance';
const stats = {
    requested: 0, handedOut: 0, missed: 0, lost: 0, destroyed: 0,
};

/** @returns {any} navigator.gpu, or undefined */
function gpuOf() {
    return typeof navigator === 'undefined' ? undefined : /** @type {any} */ (navigator).gpu;
}

function enabled() {
    return typeof navigator !== 'undefined' && !!gpuOf() && readFlag('themeDeviceSpare', true);
}

/**
 * three r188's GPUFeatureName values (src/renderers/webgpu/utils/WebGPUConstants.js, not exported
 * from 'three/webgpu'). WebGPUBackend.init requests exactly those the adapter supports; the spare
 * asks for the same set, so a theme gets the device its own init would have made.
 * tests/unit/theme-device-spare.test.js keeps this list equal to three's.
 */
export const THREE_GPU_FEATURES = Object.freeze([
    'core-features-and-limits', 'depth-clip-control', 'depth32float-stencil8', 'texture-compression-bc',
    'texture-compression-bc-sliced-3d', 'texture-compression-etc2', 'texture-compression-astc',
    'texture-compression-astc-sliced-3d', 'timestamp-query', 'indirect-first-instance', 'shader-f16',
    'rg11b10ufloat-renderable', 'bgra8unorm-storage', 'float32-filterable', 'float32-blendable',
    'clip-distances', 'dual-source-blending', 'subgroups', 'texture-formats-tier1', 'texture-formats-tier2',
]);

/**
 * @param {any} adapter a GPUAdapter
 * @returns {string[]} the features three would request on this adapter
 */
function threeFeatureList(adapter) {
    return THREE_GPU_FEATURES.filter((name) => adapter.features.has(name));
}

/**
 * Request a spare now, unless one is held or on its way.
 * @param {{ powerPreference?: string }} [options] defaults to the last theme start's
 * @returns {?Promise<any>} the spare GPUDevice (or null)
 */
export function primeThemeDevice({ powerPreference = lastPowerPreference } = {}) {
    if (!enabled()) return null;
    if (spare) return spare.promise;
    stats.requested += 1;
    /** @type {Spare} */
    const entry = { promise: /** @type {any} */ (null), device: null, powerPreference };
    entry.promise = (async () => {
        const adapter = await gpuOf().requestAdapter({
            powerPreference,
            featureLevel: 'compatibility',
            xrCompatible: false,
        });
        if (!adapter) return null;
        const device = await adapter.requestDevice({ requiredFeatures: /** @type {any} */ (threeFeatureList(adapter)) });
        device.lost?.then(() => {
            if (spare?.device === device) {
                spare = null;
                stats.lost += 1;
            }
        });
        return device;
    })().then((device) => {
        if (spare === entry) entry.device = device;
        else if (device) device.destroy(); // superseded while in flight: nobody will take it
        if (!device && spare === entry) spare = null;
        return device;
    }).catch((error) => {
        if (spare === entry) spare = null;
        console.warn('[gpu] spare theme device request failed; themes request their own:', error?.message || error);
        return null;
    });
    spare = entry;
    return entry.promise;
}

function scheduleRefill(powerPreference) {
    lastPowerPreference = powerPreference;
    if (onHold || refillTimer !== null) return;
    refillTimer = setTimeout(() => {
        refillTimer = null;
        if (onHold) return;
        primeThemeDevice({ powerPreference });
    }, REFILL_DELAY_MS);
}

/**
 * Put the spare on hold, or end the hold. On hold nothing is handed out and nothing is requested,
 * and a refill still pending is dropped, so no device is made while the caller's frames are on
 * screen. Ending the hold asks for a refill when no spare is held.
 * @param {boolean} hold
 * @param {{ handOut?: boolean }} [options] `handOut`: a spare that is held or on its way is still
 *   handed out, and the holder asks for the next one itself (see the file header)
 */
export function holdThemeDeviceSpare(hold, { handOut = false } = {}) {
    const next = hold === true;
    holdHandsOut = next && handOut === true;
    if (next === onHold) return;
    onHold = next;
    if (onHold) {
        if (refillTimer !== null) clearTimeout(refillTimer);
        refillTimer = null;
        return;
    }
    if (enabled() && !spare) scheduleRefill(lastPowerPreference);
}

/**
 * Take the spare (waiting briefly for one in flight), or null.
 * @param {string} powerPreference
 * @returns {Promise<any>} a GPUDevice, or null
 */
async function takeSpare(powerPreference) {
    const entry = spare;
    if (!entry || entry.powerPreference !== powerPreference) return null;
    let { device } = entry;
    if (!device) {
        device = await Promise.race([
            entry.promise,
            new Promise((resolve) => { setTimeout(() => resolve(null), PENDING_WAIT_MS); }),
        ]);
    }
    // Someone else may have taken it while we waited.
    if (!device || spare !== entry) return null;
    spare = null;
    return device;
}

/**
 * Give a not-yet-initialised WebGPU renderer the spare device, and make its dispose() destroy it.
 * A no-op (false) for a WebGL backend, a renderer that brings its own device or limits, an
 * initialised renderer, or when no spare is ready.
 * @param {any} renderer a WebGPURenderer before init()
 * @returns {Promise<boolean>} whether a device was injected
 */
export async function injectSpareThemeDevice(renderer) {
    const backend = renderer?.backend;
    if (!enabled() || !backend || backend.isWebGPUBackend !== true) return false;
    const params = backend.parameters;
    if (!params || params.device !== undefined) return false;
    // three defaults requiredLimits to {} (WebGPUBackend constructor); only real limits need their own device.
    const limits = params.requiredLimits;
    if (limits && typeof limits === 'object' && Object.keys(limits).length > 0) return false;
    if (renderer._initialized === true || typeof renderer.dispose !== 'function') return false;
    if (onHold && !holdHandsOut) return false; // this renderer requests its own device; no refill follows
    const powerPreference = params.powerPreference || 'high-performance';
    lastPowerPreference = powerPreference;
    const device = await takeSpare(powerPreference);
    if (!device) {
        // This renderer requests its own; the next theme start finds a spare.
        stats.missed += 1;
        scheduleRefill(powerPreference);
        return false;
    }
    params.device = device;
    stats.handedOut += 1;
    const dispose = renderer.dispose.bind(renderer);
    let disposing = false;
    let completion;
    const destroy = () => {
        try {
            device.destroy();
            stats.destroyed += 1;
        } catch (error) { /* already gone */ }
    };
    renderer.dispose = function disposeWithSpareDevice(...args) {
        // Cancellation and cleanup can both reach this renderer. Share one drain
        // and return its finally chain so BaseTheme sees the only rejection.
        if (disposing) return completion;
        disposing = true;
        try {
            const result = dispose(...args);
            if (typeof result?.then === 'function') completion = Promise.resolve(result).finally(destroy);
            else {
                destroy();
                completion = result;
            }
        } catch (error) {
            destroy();
            throw error;
        }
        return completion;
    };
    scheduleRefill(powerPreference);
    return true;
}

/** Counters for diagnostics and tests. */
export function getThemeDeviceSpareStats() {
    return {
        ...stats, held: !!spare?.device, pending: !!spare && !spare.device, onHold, holdHandsOut,
    };
}

/** Test seam: drop the held spare (destroying it) and the refill timer. */
export function resetThemeDeviceSpareForTests() {
    if (refillTimer !== null) clearTimeout(refillTimer);
    refillTimer = null;
    onHold = false;
    holdHandsOut = false;
    lastPowerPreference = 'high-performance';
    const held = spare?.device;
    spare = null;
    try { held?.destroy(); } catch (error) { /* gone */ }
    for (const key of Object.keys(stats)) stats[key] = 0;
}
