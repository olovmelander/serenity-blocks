// Shared by the pause menu at startup and the map and HUD when Odyssey loads.
// Keep this independent of the theme thumbnails and the renderer.
/** A chapter's landscape on the Atlas and the map. Keep the Pages project prefix. */
export function odysseyAtlasLandscapeUrl(chapter, doc = globalThis.document) {
    const path = `./assets/odyssey/atlas/${chapter.id}.webp`;
    return doc?.baseURI ? new URL(path, doc.baseURI).href : path;
}

/** The chapter's short name, the part before " & ": "Deep Ocean & Liquid Worlds" → "Deep Ocean". */
export function shortOdysseyChapterName(name = '') {
    const text = String(name || '').trim();
    return text.split(/\s+&\s+/)[0] || text;
}
