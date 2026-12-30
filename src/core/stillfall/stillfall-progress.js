// @ts-check

/**
 * Which Stillfall puzzles this player has solved, and which one to play next. The mode
 * reads and records it; the HUD restores it from storage at load and saves it after a
 * solve, so the mode itself never touches storage.
 */

import { STILLFALL_CATALOG, openPuzzleIds } from './puzzle-catalog.js';

/** @type {Set<string>} */
const solved = new Set();
/** @type {string | null} */
let chosen = null;

const known = (/** @type {unknown} */ id) => typeof id === 'string'
    && STILLFALL_CATALOG.some((puzzle) => puzzle.id === id);

export const stillfallProgress = {
    /**
     * Saved solves. An id the bank no longer has (a puzzle renamed or retired) is kept
     * and written back untouched, so a save never loses a solve.
     * @param {Iterable<unknown>} ids
     */
    restore(ids) {
        solved.clear();
        for (const id of ids) if (typeof id === 'string') solved.add(id);
    },

    /** @returns {string[]} */
    solvedIds() {
        return [...solved];
    },

    /** @param {string} id @returns {boolean} whether it was a first solve */
    markSolved(id) {
        if (!known(id) || solved.has(id)) return false;
        solved.add(id);
        return true;
    },

    /** Picks the puzzle the next start plays. @param {string} id */
    choose(id) {
        if (known(id)) chosen = id;
    },

    /** @returns {Set<string>} */
    openIds() {
        return openPuzzleIds(solved);
    },

    /**
     * The chosen puzzle if it is open, else the first open one not yet solved, else
     * the first puzzle.
     * @returns {string}
     */
    current() {
        const open = openPuzzleIds(solved);
        if (chosen && open.has(chosen)) return chosen;
        return STILLFALL_CATALOG.find((p) => open.has(p.id) && !solved.has(p.id))?.id
            ?? STILLFALL_CATALOG[0].id;
    },

    /**
     * The puzzle to go on to after `id`: the next open unsolved one, else an earlier open
     * unsolved one, else the next open one; null when nothing else is open.
     * @param {string} id
     * @returns {string | null}
     */
    after(id) {
        const open = openPuzzleIds(solved);
        const index = STILLFALL_CATALOG.findIndex((p) => p.id === id);
        const later = STILLFALL_CATALOG.slice(index + 1).filter((p) => open.has(p.id));
        const earlier = STILLFALL_CATALOG.slice(0, Math.max(0, index)).filter((p) => open.has(p.id));
        const unsolved = (/** @type {{ id: string }} */ p) => !solved.has(p.id);
        return (later.find(unsolved) || earlier.find(unsolved) || later[0])?.id ?? null;
    },

    /** @returns {boolean} whether every puzzle in the bank is solved */
    allSolved() {
        return STILLFALL_CATALOG.every((p) => solved.has(p.id));
    },
};
