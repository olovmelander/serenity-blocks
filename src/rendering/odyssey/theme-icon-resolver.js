/**
 * @fileoverview Theme icon URL resolver for Odyssey level node rendering.
 *
 * A theme's `icon` in the registry names its master, `<id>-theme-icon.png`. The game ships
 * the master's twin in a smaller format (`scripts/bake-theme-icon-runtime.mjs`), so the files
 * the build hands over have the same path with another extension. A theme's icon is therefore
 * matched by path first and, failing that, by path without its extension.
 */

function isNonEmptyString(value) {
    return typeof value === 'string' && value.length > 0;
}

function isThemeIconModuleLoader(value) {
    return typeof value === 'function';
}

function isThemeIconAssetReference(value) {
    return isNonEmptyString(value) || isThemeIconModuleLoader(value);
}

function toThemesRelativePath(pathValue) {
    if (typeof pathValue !== 'string' || pathValue.length === 0) {
        return null;
    }

    const normalized = pathValue.replace(/\\/g, '/');
    const themesToken = 'themes/';
    const themesIndex = normalized.lastIndexOf(themesToken);

    if (themesIndex >= 0) {
        return normalized.slice(themesIndex + themesToken.length);
    }

    return normalized.replace(/^(\.\/|\.\.\/)+/, '');
}

function toFileName(pathValue) {
    if (typeof pathValue !== 'string' || pathValue.length === 0) {
        return null;
    }

    const normalized = pathValue.replace(/\\/g, '/');
    const idx = normalized.lastIndexOf('/');
    return idx >= 0 ? normalized.slice(idx + 1) : normalized;
}

/** A path without its file extension: the master and its twin share it. */
function toStem(pathValue) {
    if (typeof pathValue !== 'string') {
        return null;
    }
    const dot = pathValue.lastIndexOf('.');
    return dot > pathValue.lastIndexOf('/') ? pathValue.slice(0, dot) : pathValue;
}

/**
 * Build lookup of theme id to icon URL emitted by Vite.
 *
 * @param {Array<{id: string, icon?: string}>} registry
 * @param {Record<string, string | Function>} iconModules - Result of import.meta.glob(...)
 * @returns {Map<string, string | Function>}
 */
export function buildThemeIconLookup(registry, iconModules) {
    const lookup = new Map();
    if (!Array.isArray(registry)) {
        return lookup;
    }

    const byRelativePath = new Map();
    const byFileName = new Map();
    const byRelativeStem = new Map();
    const byFileStem = new Map();

    Object.entries(iconModules || {}).forEach(([modulePath, iconUrl]) => {
        if (!isThemeIconAssetReference(iconUrl)) {
            return;
        }

        const relativePath = toThemesRelativePath(modulePath);
        if (!relativePath) {
            return;
        }

        byRelativePath.set(relativePath, iconUrl);

        const fileName = toFileName(relativePath);
        if (fileName && !byFileName.has(fileName)) {
            byFileName.set(fileName, iconUrl);
        }

        const relativeStem = toStem(relativePath);
        if (!byRelativeStem.has(relativeStem)) {
            byRelativeStem.set(relativeStem, iconUrl);
        }
        const fileStem = toStem(fileName);
        if (fileStem && !byFileStem.has(fileStem)) {
            byFileStem.set(fileStem, iconUrl);
        }
    });

    registry.forEach((theme) => {
        const themeId = theme?.id;
        if (!themeId) {
            return;
        }

        const relativeIconPath = toThemesRelativePath(theme?.icon);
        if (!relativeIconPath) {
            return;
        }

        const direct = byRelativePath.get(relativeIconPath);
        if (direct) {
            lookup.set(themeId, direct);
            return;
        }

        const fileName = toFileName(relativeIconPath);
        const byName = fileName ? byFileName.get(fileName) : null;
        if (byName) {
            lookup.set(themeId, byName);
            return;
        }

        // The master's twin: the same path, or the same file name, in another format.
        const twin = byRelativeStem.get(toStem(relativeIconPath)) || byFileStem.get(toStem(fileName));
        if (twin) {
            lookup.set(themeId, twin);
        }
    });

    return lookup;
}

function getLookupValue(themeId, lookup) {
    if (!themeId || !lookup) {
        return null;
    }

    if (lookup instanceof Map) {
        return lookup.get(themeId) || null;
    }

    if (typeof lookup === 'object') {
        return lookup[themeId] || null;
    }

    return null;
}

/**
 * Resolve the asset reference for a theme id with fallback support.
 *
 * @param {string} themeId
 * @param {Map<string, string | Function> | Object} lookup
 * @param {string} fallbackThemeId
 * @returns {string | Function | null}
 */
export function resolveThemeIconValue(themeId, lookup, fallbackThemeId = 'forest') {
    const direct = getLookupValue(themeId, lookup);
    if (direct) {
        return direct;
    }

    if (!fallbackThemeId) {
        return null;
    }

    return getLookupValue(fallbackThemeId, lookup);
}

/**
 * Resolve the icon URL for a theme id with fallback support.
 *
 * @param {string} themeId
 * @param {Map<string, string | Function> | Object} lookup
 * @param {string} fallbackThemeId
 * @returns {string|null}
 */
export function resolveThemeIconUrl(themeId, lookup, fallbackThemeId = 'forest') {
    const resolved = resolveThemeIconValue(themeId, lookup, fallbackThemeId);
    return isNonEmptyString(resolved) ? resolved : null;
}

/**
 * Resolve a theme icon asset reference to a URL, supporting lazy import.meta.glob loaders.
 *
 * @param {string} themeId
 * @param {Map<string, string | Function> | Object} lookup
 * @param {string} fallbackThemeId
 * @returns {Promise<string|null>}
 */
export async function resolveThemeIconAssetUrl(themeId, lookup, fallbackThemeId = 'forest') {
    const resolved = resolveThemeIconValue(themeId, lookup, fallbackThemeId);

    if (isNonEmptyString(resolved)) {
        return resolved;
    }

    if (!isThemeIconModuleLoader(resolved)) {
        return null;
    }

    const moduleValue = await resolved();
    const assetUrl = moduleValue?.default || moduleValue;
    return isNonEmptyString(assetUrl) ? assetUrl : null;
}
