/**
 * The chapter the UI wears. The map's header and the play rail's tray take the glass and the
 * light of the chapter the world is SHOWING: each wears `data-ody-chapter` itself, which the
 * stylesheet turns into --ody-hue-rgb, --ody-glass-rgb ... for what is inside it
 * (public/styles/odyssey-shared.css, generated from src/core/odyssey/data/chapter-looks.js).
 * Surfaces about one orb (its card, its briefing, its outcome sheet) wear that orb's chapter
 * themselves.
 *
 * The world's chapter is read from the board a few times a second while the map shows: it
 * changes when the camera crosses a seam, wherever that happens (a scroll, a glide, the opening
 * sweep), and a poll that small costs nothing and misses none of them.
 *
 * Only those two wear it, never the page's root. The properties are inherited, so on the root
 * every element of the document was styled again at each seam the camera crossed: 1,026
 * elements in 9.7-11.1 ms on the dev laptop (traced 2026-12-10), a frame of 12.5 ms in the
 * middle of a glide at 240 Hz. On the wearers it is the header's own elements and the tray:
 * 142 elements in 1.7 ms (docs/ODYSSEY_PERF_AUDIT_2026-12-09.md, section 14).
 *
 * The header's night still turns over 1.4 s when its chapter changes. So where the map goes out
 * of view or comes back under a shut gate, the mode says so at that moment
 * (wearOdysseyChapterInView) and the header comes up in its chapter's night; left to the poll
 * it turned up to 300 ms later, on a frame of the gate's opening.
 */
import { getOdysseyChapterLook, odysseyLookHex } from '../../core/odyssey/data/chapter-looks.js';

/** How often the world's chapter is read while the map shows (ms). */
export const CHAPTER_LOOK_WATCH_MS = 300;

/**
 * The elements that wear the chapter the world shows: the map's overlay (its header, charm chip
 * and arrival card; public/styles/odyssey-map.css) and the play rail's tray.
 */
export const CHAPTER_LOOK_WEARER_IDS = Object.freeze(['odyssey-board-overlay', 'sb-play-rail']);

let watch = null;

/** The chapter's light as '#rrggbb' (the journey overlay's colour, focus rings, rules). */
export function odysseyChapterColor(chapterId) {
    return odysseyLookHex(getOdysseyChapterLook(chapterId).accent);
}

/** Free scrolling can cross a chapter without selecting an orb or refreshing the save. */
export function markOdysseyMapLocation(chapterId, doc) {
    const number = doc.getElementById('odyssey-map-chapter');
    if (!number || !chapterId) return;
    const id = String(chapterId);
    if (number.textContent !== id) number.textContent = id;
    const name = doc.getElementById('odyssey-map-place');
    const meter = doc.getElementById('odyssey-map-meter');
    for (const group of meter?.children || []) {
        group.classList.toggle('is-selected', group.dataset.odyChapter === id);
    }
    const stops = doc.getElementById('odyssey-map-stops');
    for (const stop of stops?.children || []) {
        const viewing = stop.dataset.odyChapter === id;
        if (viewing && name && name.textContent !== stop.dataset.place) name.textContent = stop.dataset.place;
        const current = viewing ? 'location' : 'false';
        if (stop.getAttribute('aria-current') !== current) stop.setAttribute('aria-current', current);
    }
}

/**
 * Put a chapter on the map's header and the play rail (or take it off with null). A wearer that
 * is not in the page yet is skipped, and dressed by the next call that finds it.
 * @param {number|null} chapterId
 * @param {Document} [doc]
 * @returns {boolean} whether any wearer changed
 */
export function wearOdysseyChapter(chapterId, doc = globalThis.document) {
    if (typeof doc?.getElementById !== 'function') return false;
    const next = Number.isInteger(chapterId) && chapterId >= 1 ? String(getOdysseyChapterLook(chapterId).id) : null;
    let changed = false;
    for (const id of CHAPTER_LOOK_WEARER_IDS) {
        const wearer = doc.getElementById(id);
        if (!wearer?.dataset || (wearer.dataset.odyChapter ?? null) === next) continue;
        if (next === null) delete wearer.dataset.odyChapter;
        else wearer.dataset.odyChapter = next;
        changed = true;
    }
    if (changed) markOdysseyMapLocation(next, doc);
    return changed;
}

/** The chapter the world shows while the map does, else null (an orb is being played, the mode left). */
function chapterInView(mode) {
    if (!mode?.isActive || mode.isInBoardView === false) return null;
    const chapter = Number(mode.boardController?.lastActiveChapter);
    return Number.isInteger(chapter) ? chapter : null;
}

/**
 * Wear, now, what the watch would put on at its next reading.
 * @param {object} mode OdysseyMode (isActive, isInBoardView, boardController.lastActiveChapter)
 * @param {Document} [doc]
 * @returns {boolean} whether any wearer changed
 */
export function wearOdysseyChapterInView(mode, doc = globalThis.document) {
    return wearOdysseyChapter(chapterInView(mode), doc);
}

/**
 * Keep the header and the rail wearing the chapter the world shows, for as long as the mode is
 * active. Idempotent per mode (asking again dresses a wearer made since, at once: a new overlay
 * must not come up in the default night and then turn); a new mode replaces the old watch; the
 * watch ends itself (and takes the chapter off) once the mode has left.
 * @param {object} mode OdysseyMode (isActive, isInBoardView, boardController.lastActiveChapter)
 * @param {{doc?: Document, windowRef?: Window}} [options]
 * @returns {() => void} stop
 */
export function watchOdysseyChapterInView(mode, { doc = globalThis.document, windowRef = globalThis.window } = {}) {
    if (watch?.mode === mode) {
        if (mode?.isActive) wearOdysseyChapterInView(mode, doc);
        return watch.stop;
    }
    watch?.stop();
    if (!mode || typeof windowRef?.setInterval !== 'function') return () => {};
    const tick = () => {
        if (!mode.isActive) {
            watch?.stop();
            return;
        }
        wearOdysseyChapterInView(mode, doc);
    };
    const timer = windowRef.setInterval(tick, CHAPTER_LOOK_WATCH_MS);
    const stop = () => {
        windowRef.clearInterval(timer);
        if (watch?.mode === mode) watch = null;
        wearOdysseyChapter(null, doc);
    };
    watch = { mode, stop };
    tick();
    return stop;
}

/** Test seam: end any watch. */
export function resetOdysseyChapterLookForTests() {
    watch?.stop();
    watch = null;
}
