// @ts-check

// This project ships without WebGPU ambient declarations. Describe just
// the adapter request and device operations used by the two warm-up paths.
/** @typedef {{ lost: Promise<unknown>, destroy: () => void }} WarmDevice */
/**
 * @typedef {{
 *   features: ReadonlySet<string>,
 *   requestDevice: (options: {requiredFeatures: string[]}) => Promise<WarmDevice>
 * }} WarmAdapter
 */
/**
 * @typedef {{ requestAdapter: (options?: {
 *   powerPreference: string, featureLevel: string, xrCompatible: boolean
 * }) => Promise<WarmAdapter | null> }} BrowserGPU
 */

/** Access itself can throw in a restricted document. Do not cache a denial. */
export function browserGPU() {
    try {
        const nav = /** @type {Navigator & {gpu?: BrowserGPU}} */ (globalThis.navigator);
        return nav?.gpu ?? null;
    } catch {
        return null;
    }
}

/** Backend selection shared by the standalone UI stages. */
export function wantsWebGL() {
    const params = new URLSearchParams(globalThis.location?.search || '');
    const forced = params.has('forceWebGL')
        && ['', '1', 'true', 'yes', 'on'].includes((params.get('forceWebGL') || '').toLowerCase());
    return forced || !browserGPU();
}
