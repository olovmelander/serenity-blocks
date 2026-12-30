// A bookmark is a device preference. It never grants access or changes a collection.
const KEY = 'serenityBlocks_worldFavorites_v1';
const panels = new WeakMap();

/** Only an absent key is an empty collection. Preserve unknown worlds on disk. */
function savedFavorites(storage) {
    try {
        const raw = storage.localStorage.getItem(KEY);
        if (raw == null) return new Set();
        const ids = JSON.parse(raw);
        if (Array.isArray(ids) && ids.every((id) => typeof id === 'string')) return new Set(ids);
    } catch { /* The Hub also works when storage is disabled. */ }
    return null;
}

export function readFavorites(themes, storage = globalThis) {
    const saved = savedFavorites(storage);
    const catalog = themes.map((theme) => theme.id);
    const visible = new Set(catalog.filter((id) => saved?.has(id)));
    panels.set(visible, { catalog, edits: new Map() });
    return visible;
}

export function toggleFavorite(ids, id, storage = globalThis) {
    if (ids.has(id)) ids.delete(id);
    else ids.add(id);
    // A panel can outlive a storage outage or another tab's edits. Reapply
    // just this panel's pending choices, including explicit removals.
    const panel = panels.get(ids);
    const edits = panel?.edits ?? new Map();
    edits.set(id, ids.has(id));
    const saved = savedFavorites(storage);
    if (!saved) return false;
    for (const [world, chosen] of edits) {
        if (chosen) saved.add(world);
        else saved.delete(world);
    }
    try {
        storage.localStorage.setItem(KEY, JSON.stringify([...saved]));
    } catch {
        return false;
    }
    edits.clear();
    if (panel) {
        ids.clear();
        for (const world of panel.catalog) if (saved.has(world)) ids.add(world);
    }
    return true;
}
