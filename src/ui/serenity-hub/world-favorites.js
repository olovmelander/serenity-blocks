// A bookmark is a device preference. It never grants access or changes a collection.
const KEY = 'serenityBlocks_worldFavorites_v1';

export function readFavorites(themes, storage = globalThis) {
    try {
        const ids = JSON.parse(storage.localStorage.getItem(KEY) || '[]');
        if (Array.isArray(ids)) return new Set(themes.map((t) => t.id).filter((id) => ids.includes(id)));
    } catch { /* The Hub also works when storage is disabled. */ }
    return new Set();
}

export function toggleFavorite(ids, id, storage = globalThis) {
    if (ids.has(id)) ids.delete(id);
    else ids.add(id);
    try {
        storage.localStorage.setItem(KEY, JSON.stringify([...ids]));
        return true;
    } catch {
        return false;
    }
}
