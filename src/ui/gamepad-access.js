// @ts-check

/** @typedef {{ allowsFeature: (name: string) => boolean }} Policy */

/**
 * An empty list means no devices yet. A null result means the browser
 * cannot provide input, even if it exposes navigator.getGamepads.
 * @returns {(Gamepad|null)[]|null}
 */
export function readGamepads() {
    try {
        const doc = /** @type {Document & { permissionsPolicy?: Policy, featurePolicy?: Policy }} */ (
            globalThis.document
        );
        const policy = doc?.permissionsPolicy ?? doc?.featurePolicy;
        if (policy?.allowsFeature?.('gamepad') === false) return null;
        return globalThis.navigator?.getGamepads?.() ?? null;
    } catch {
        // A sandboxed or inactive document can throw SecurityError.
        return null;
    }
}
