// @ts-check
/**
 * A SOLID ROW (2026-12-06): a row of blocks that stays one body, gaps and all, for as long as any
 * of it is on the board.
 *
 * Olov, of Odyssey's orb 8: the rubble rows "behave strangely when you clear the first row". A
 * garbage row goes in as one piece, but a piece only holds together where its cells touch: after
 * every clear the board is split again into same-id cells that touch (findConnectedComponents),
 * so from the first clear anywhere on the board each row was the loose runs between its gaps, and
 * every run with nothing under it fell into the gaps of the row below. On orb 8 four rubble
 * cells changed place, a gap crossed from one side of the well to the other, and a piece lying on
 * the rubble sank two rows into it. Once, at the first clear, on 17 of the 29 orbs that start
 * with the generic rows.
 *
 * The body's id is the one thing that survives every clear, settle and cascade (the split
 * rebuilds each piece from the grid and keeps only its id, type and colour), so the id says it:
 * cells that share a solid row's id are one body whether they touch or not. Every split reads
 * that here: the game's (cascade-helpers.js) and the bots' two (ai/cascade-simulator.js, and
 * the labelled board of stillfall/stillfall-cascade.js through ai/gravity-search.js).
 *
 * Who asks for one: an Odyssey orb's starting rows and its rising tide (garbage entries with
 * `solidRow`, core/garbage.js). Versus attacks, Infinity and Odyssey's rival duels do not.
 */

/** What a solid row's id starts with. */
export const SOLID_ROW_ID = 'solid-row:';

/**
 * The id of the solid row called `name` (unique on its board).
 * @param {string} name
 * @returns {string}
 */
export function solidRowId(name) {
    return `${SOLID_ROW_ID}${name}`;
}

/**
 * Whether cells with this id are one body even where they do not touch.
 * @param {unknown} id
 * @returns {boolean}
 */
export function isSolidRowId(id) {
    return typeof id === 'string' && id.startsWith(SOLID_ROW_ID);
}
