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
