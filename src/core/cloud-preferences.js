// @ts-check
// Only these preferences belong to the account. Keep per-device settings
// out of both Cloud documents and the unsent fields in the local profile.
export const CLOUD_SETTINGS_KEYS = [
    'gameMode',
    'dasDelay',
    'dasInterval',
    'musicTrack',
    'soundSet',
    'musicVolume',
    'sfxVolume',
    'backgroundMode',
    'backgroundTheme',
    'themeLinkedMode',
    'themeLinkedSfx',
    'autoThemeChange',
    'randomThemeInterval',
    'reducedMotion',
    'reduceFlashing',
    'pieceLockRipple',
    'pieceLockRippleColor',
    'comboPopupEffect',
    'lineClearEffects',
    'backgroundComboEffects',
    'themeBasedTetrominos',
    'controlScheme',
];

export const CLOUD_KEYBIND_KEYS = [
    'keyBindings',
    'player2KeyBindings',
    'gamepadBindings', 'player2GamepadBindings', 'player3GamepadBindings', 'player4GamepadBindings',
    'serenityKeyBindings',
    'serenityGamepadBindings',
    // Which pad layout serenityGamepadBindings is in (core/controller-layout.js).
    'controllerLayoutVersion',
];

const shared = new Set([...CLOUD_SETTINGS_KEYS, ...CLOUD_KEYBIND_KEYS]);

/** @param {string} key */
export function sharedPreference(key) {
    return shared.has(key);
}

// Both the UUID and the fallback use a small ASCII alphabet. These are
// opaque write identities. They are never ordered or used as timestamps.
export function isPreferenceId(value) {
    return typeof value === 'string' && /^[a-zA-Z0-9.-]{1,64}$/.test(value);
}

// Each Cloud document can outlive a locked local profile and its fallback
// acknowledgment. Retain one receipt per recent profile, so many uploads
// from a second device cannot displace the first device's receipt.
const MAX_WRITERS = 16;
const MAX_EDITS = 128; // all keyboard and pad actions fit in a single batch

function validPath(path, fields) {
    if (path.length > 96) return false;
    const [key, action, extra] = path.split('.');
    return fields.includes(key) && extra === undefined
        && (action === undefined || (key.endsWith('Bindings') && /^[a-zA-Z][a-zA-Z0-9]{0,47}$/.test(action)));
}

export function validPreferenceReceipts(receipts, fields) {
    if (receipts === undefined) return true;
    if (receipts?.version !== 1 || Object.keys(receipts).length !== 2
        || !Array.isArray(receipts.writers) || receipts.writers.length > MAX_WRITERS) {
        return false;
    }
    const seen = new Set();
    return receipts.writers.every((entry) => {
        if (!isPreferenceId(entry?.writer) || Object.keys(entry).length !== 2 || seen.has(entry.writer)) return false;
        seen.add(entry.writer);
        const { edits } = entry;
        if (!edits || typeof edits !== 'object' || Array.isArray(edits)) return false;
        const paths = Object.keys(edits);
        return paths.length > 0 && paths.length <= MAX_EDITS
            && paths.every((path) => validPath(path, fields) && isPreferenceId(edits[path]));
    });
}

export function withPreferenceReceipt(previous, batch) {
    if (!batch) return previous;
    const writers = previous?.writers || [];
    const prior = writers.find(({ writer }) => writer === batch.writer);
    // Two uploads can settle while the profile on disk still awaits both.
    // Keep the latest confirmation for each field, newest edits first.
    const edits = { ...batch.edits };
    let remaining = MAX_EDITS - Object.keys(edits).length;
    for (const [path, id] of Object.entries(prior?.edits || {})) {
        if (remaining <= 0) break;
        if (Object.hasOwn(edits, path)) continue;
        edits[path] = id;
        remaining -= 1;
    }
    const other = writers.filter(({ writer }) => writer !== batch.writer);
    const current = { writer: batch.writer, edits };
    return { version: 1, writers: [current, ...other].slice(0, MAX_WRITERS) };
}

export function confirmedPreferenceEdits(receipts, batch) {
    if (!batch) return null;
    const receipt = receipts?.writers.find(({ writer }) => writer === batch.writer);
    if (!receipt) return null;
    const keys = [];
    const partial = new Map();
    for (const [path, id] of Object.entries(batch.edits)) {
        if (receipt.edits[path] !== id) continue;
        const [key, action] = path.split('.');
        if (!action) keys.push(key);
        else {
            if (!partial.has(key)) partial.set(key, new Map());
            partial.get(key).set(action, id);
        }
    }
    return keys.length || partial.size ? { keys, partial } : null;
}
