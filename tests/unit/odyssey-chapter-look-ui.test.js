/**
 * The chapter the UI wears (src/ui/odyssey/odyssey-chapter-look.js): the map's header and the
 * play rail's tray take the look of the chapter the world is showing. They wear it themselves;
 * the page's root never does (every element of the document would be styled again at each seam).
 */
import {
    afterEach, describe, expect, it,
} from 'vitest';
import {
    CHAPTER_LOOK_WATCH_MS, CHAPTER_LOOK_WEARER_IDS, odysseyChapterColor, resetOdysseyChapterLookForTests,
    watchOdysseyChapterInView, wearOdysseyChapter, wearOdysseyChapterInView,
} from '../../src/ui/odyssey/odyssey-chapter-look.js';
import { ODYSSEY_CHAPTER_LOOKS, odysseyLookHex } from '../../src/core/odyssey/data/chapter-looks.js';

/** A page with the given wearers in it (all of them unless told), and a root that must stay bare. */
function page(ids = CHAPTER_LOOK_WEARER_IDS) {
    const elements = new Map(ids.map((id) => [id, { id, dataset: {} }]));
    return {
        elements,
        documentElement: { dataset: {} },
        getElementById: (id) => elements.get(id) ?? null,
        add(id) { elements.set(id, { id, dataset: {} }); },
        /** What each wearer in the page wears (null: nothing). */
        worn() { return [...elements.values()].map((element) => element.dataset.odyChapter ?? null); },
    };
}

/** A window whose intervals the test steps by hand. */
function fakeWindow(settings = {}) {
    const timers = new Map();
    let next = 1;
    return {
        settings,
        timers,
        setInterval: (callback) => { timers.set(next, callback); return next++; },
        clearInterval: (id) => { timers.delete(id); },
        tick() { [...timers.values()].forEach((callback) => callback()); },
    };
}

describe('the chapter the map\'s header and the play rail wear', () => {
    afterEach(() => resetOdysseyChapterLookForTests());

    it('is put on the header\'s overlay and the rail, and taken off again', () => {
        expect(CHAPTER_LOOK_WEARER_IDS).toEqual(['odyssey-board-overlay', 'sb-play-rail']);
        const doc = page();
        expect(wearOdysseyChapter(3, doc)).toBe(true);
        expect(doc.worn()).toEqual(['3', '3']);
        expect(wearOdysseyChapter(3, doc)).toBe(false);
        expect(wearOdysseyChapter(null, doc)).toBe(true);
        expect(doc.worn()).toEqual([null, null]);
        expect('odyChapter' in doc.elements.get('sb-play-rail').dataset).toBe(false);
        // Nothing that is not a chapter is ever worn.
        for (const bad of [0, 2.5, NaN, undefined, 'x']) expect(wearOdysseyChapter(bad, doc)).toBe(false);
        expect(wearOdysseyChapter(3, null)).toBe(false);
        expect(wearOdysseyChapter(3, {})).toBe(false);
    });

    it('never touches the page\'s root: a chapter there restyles every element at each seam', () => {
        const doc = page();
        const mode = { isActive: true, isInBoardView: true, boardController: { lastActiveChapter: 2 } };
        const windowRef = fakeWindow();
        watchOdysseyChapterInView(mode, { doc, windowRef });
        mode.boardController.lastActiveChapter = 3;
        windowRef.tick();
        wearOdysseyChapterInView(mode, doc);
        mode.isActive = false;
        windowRef.tick();
        expect(doc.documentElement.dataset).toEqual({});
    });

    it('dresses a wearer that comes into the page later', () => {
        const doc = page(['sb-play-rail']);
        expect(wearOdysseyChapter(5, doc)).toBe(true);
        expect(doc.worn()).toEqual(['5']);
        // The map's overlay is built: the same chapter again is a change for it alone.
        doc.add('odyssey-board-overlay');
        expect(wearOdysseyChapter(5, doc)).toBe(true);
        expect(doc.worn()).toEqual(['5', '5']);
        expect(wearOdysseyChapter(5, doc)).toBe(false);
        // A page with neither wearer yet has nothing to change.
        expect(wearOdysseyChapter(5, page([]))).toBe(false);
    });

    it('gives each chapter\'s light from the one table', () => {
        expect(ODYSSEY_CHAPTER_LOOKS.map((look) => odysseyChapterColor(look.id)))
            .toEqual(ODYSSEY_CHAPTER_LOOKS.map((look) => odysseyLookHex(look.accent)));
        expect(odysseyChapterColor(99)).toBe(odysseyChapterColor(1));
    });

    it('follows the world while the map shows, lets go while an orb is played, and ends with the mode', () => {
        const doc = page();
        const windowRef = fakeWindow();
        const mode = { isActive: true, isInBoardView: true, boardController: { lastActiveChapter: 2 } };
        const stop = watchOdysseyChapterInView(mode, { doc, windowRef });
        expect(doc.worn()).toEqual(['2', '2']);
        expect(windowRef.timers.size).toBe(1);
        expect(CHAPTER_LOOK_WATCH_MS).toBeGreaterThanOrEqual(200);
        // Asking again for the same mode starts nothing new.
        expect(watchOdysseyChapterInView(mode, { doc, windowRef })).toBe(stop);
        expect(windowRef.timers.size).toBe(1);
        // The camera crosses a seam.
        mode.boardController.lastActiveChapter = 3;
        windowRef.tick();
        expect(doc.worn()).toEqual(['3', '3']);
        // An orb is being played: the world is not showing, so nothing wears a chapter.
        mode.isInBoardView = false;
        windowRef.tick();
        expect(doc.worn()).toEqual([null, null]);
        mode.isInBoardView = true;
        windowRef.tick();
        expect(doc.worn()).toEqual(['3', '3']);
        // The mode leaves: the watch ends itself and the wearers are left clean.
        mode.isActive = false;
        windowRef.tick();
        expect(windowRef.timers.size).toBe(0);
        expect(doc.worn()).toEqual([null, null]);
    });

    it('dresses an overlay built under a running watch at once, not at the next reading', () => {
        const doc = page(['sb-play-rail']);
        const windowRef = fakeWindow();
        const mode = { isActive: true, isInBoardView: true, boardController: { lastActiveChapter: 6 } };
        const stop = watchOdysseyChapterInView(mode, { doc, windowRef });
        doc.add('odyssey-board-overlay');
        // The header's refresh asks for the watch again (scheduleOdysseyMapHeader): no tick has run.
        expect(watchOdysseyChapterInView(mode, { doc, windowRef })).toBe(stop);
        expect(doc.worn()).toEqual(['6', '6']);
        // A mode that has left is not dressed by the asking: its watch ends at its next reading.
        mode.isActive = false;
        doc.elements.get('odyssey-board-overlay').dataset.odyChapter = '1';
        watchOdysseyChapterInView(mode, { doc, windowRef });
        expect(doc.elements.get('odyssey-board-overlay').dataset.odyChapter).toBe('1');
        windowRef.tick();
        expect(doc.worn()).toEqual([null, null]);
    });

    it('wears or lets go at once when the mode says the map came back or went out of view', () => {
        const doc = page();
        const mode = { isActive: true, isInBoardView: false, boardController: { lastActiveChapter: 4 } };
        expect(wearOdysseyChapterInView(mode, doc)).toBe(false); // an orb is played: nothing to take off
        mode.isInBoardView = true;
        expect(wearOdysseyChapterInView(mode, doc)).toBe(true);
        expect(doc.worn()).toEqual(['4', '4']);
        // The watch's next reading then finds nothing to change (no second restyle).
        const windowRef = fakeWindow();
        watchOdysseyChapterInView(mode, { doc, windowRef });
        windowRef.tick();
        expect(wearOdysseyChapterInView(mode, doc)).toBe(false);
        mode.isInBoardView = false;
        expect(wearOdysseyChapterInView(mode, doc)).toBe(true);
        expect(doc.worn()).toEqual([null, null]);
        // A map that is being rebuilt has no chapter to give yet: the watch puts it on later.
        expect(wearOdysseyChapterInView({ isActive: true, isInBoardView: true, boardController: null }, doc)).toBe(false);
        expect(wearOdysseyChapterInView(null, doc)).toBe(false);
    });

    it('replaces the watch for a new mode and survives a board that is not there yet', () => {
        const doc = page();
        const windowRef = fakeWindow();
        watchOdysseyChapterInView({ isActive: true, isInBoardView: true, boardController: null }, { doc, windowRef });
        expect(doc.worn()).toEqual([null, null]);
        watchOdysseyChapterInView({
            isActive: true, isInBoardView: true, boardController: { lastActiveChapter: 7 },
        }, { doc, windowRef });
        expect(windowRef.timers.size).toBe(1);
        expect(doc.worn()).toEqual(['7', '7']);
        expect(() => watchOdysseyChapterInView(null, { doc, windowRef: {} })()).not.toThrow();
    });
});
