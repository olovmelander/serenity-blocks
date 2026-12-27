/**
 * Shared cascade primitives (plan §5.2).
 *
 * These four functions are the deterministic core both cascade paths execute:
 * the legacy async processPhysics loop (physics.js) and the pure synchronous
 * resolveCascade (cascade-resolver.js). They live in this leaf module so both
 * can import the SAME implementations — identity by construction for the
 * differential gate — without a physics⇄resolver import cycle (no-circular is
 * a hard boundary gate). physics.js re-exports them for existing consumers.
 *
 * Both physics paths consume these same rules. Behavioral corrections, including
 * preserving survivor coordinates while clearing rows, must retain the §5.10
 * differential gate rather than changing only one path.
 */
import { HIDDEN_ROWS, COLORS } from './constants.js';
import { rebuildBoardGridFromPieces } from './board.js';
import { isSolidRowId } from './solid-rows.js';

const CASCADE_DEBUG = false;
/* eslint-disable no-console */
function cascadeLog(...args) {
    if (CASCADE_DEBUG) console.log(...args);
}
/* eslint-enable no-console */

/**
 * Determines if a specific board position is part of a given piece
 * @param {number} boardX - X coordinate on the board
 * @param {number} boardY - Y coordinate on the board
 * @param {Object} piece - The piece to check against
 * @returns {boolean} True if the position is part of the piece
 */
export function isPartOfPiece(boardX, boardY, piece) {
    const localX = boardX - piece.x;
    const localY = boardY - piece.y;
    if (
        localY >= 0
        && localY < piece.shape.length
        && localX >= 0
        && localX < piece.shape[0].length
    ) {
        return piece.shape[localY][localX] > 0;
    }
    return false;
}

/**
 * An Infinity kick can lock across row zero. Include the overhang in
 * the flood fill so gravity gets the whole fragment, even if the row
 * that cleared contained its last visible cell. Never grow the well.
 */
export function splitClearedBoard(grid, pieces, isInfinityMode) {
    if (!isInfinityMode || !pieces.some((p) => p.y < 0)) return findConnectedComponents(grid);
    const above = pieces.filter((p) => p.y < 0 && p.y >= -p.shape.length);
    if (!above.length) return findConnectedComponents(grid);
    const depth = Math.max(...above.map((p) => -p.y));
    const rows = Array.from({ length: depth }, () => Array(grid[0].length).fill(null));
    rebuildBoardGridFromPieces(above.map((p) => ({ ...p, y: p.y + depth })), rows);
    const fragments = findConnectedComponents(rows.concat(grid));
    fragments.forEach((p) => { p.y -= depth; });
    return fragments;
}

/**
 * Splits the board into connected components (individual blocks or clusters)
 * Uses flood fill algorithm to find connected blocks with the same ID; a solid row's cells are one
 * component whether they touch or not (solid-rows.js). A hidden cell's blind
 * time (cell.blind, blind.js) goes with it onto its new piece; only cells with the same blind
 * time join (one piece's cells always share it, so this never splits a piece in play).
 * @param {Array<Array>} boardData - The current board state
 * @returns {Array<Object>} Array of piece objects representing connected components
 */
export function findConnectedComponents(boardData) {
    const pieces = [];
    const visited = Array.from({ length: boardData.length }, () => Array(boardData[0].length).fill(false));

    for (let r = 0; r < boardData.length; r++) {
        for (let c = 0; c < boardData[0].length; c++) {
            if (boardData[r][c] !== null && !visited[r][c]) {
                const cellData = boardData[r][c];
                const component = [];
                const queue = [[r, c]];
                visited[r][c] = true;

                let minR = r;
                let maxR = r;
                let minC = c;
                let maxC = c;

                // Flood fill to find all connected blocks
                while (queue.length > 0) {
                    const [row, col] = queue.shift();
                    component.push({ r: row, c: col });

                    minR = Math.min(minR, row);
                    maxR = Math.max(maxR, row);
                    minC = Math.min(minC, col);
                    maxC = Math.max(maxC, col);

                    // Check 4 adjacent cells (up, down, left, right)
                    [
                        [-1, 0],
                        [1, 0],
                        [0, -1],
                        [0, 1],
                    ].forEach(([dr, dc]) => {
                        const nr = row + dr;
                        const nc = col + dc;
                        if (
                            nr >= 0
                            && nr < boardData.length
                            && nc >= 0
                            && nc < boardData[0].length
                            && !visited[nr][nc]
                            && boardData[nr][nc] !== null
                            && boardData[nr][nc].id === cellData.id
                            && (boardData[nr][nc].blind || 0) === (cellData.blind || 0)
                        ) {
                            visited[nr][nc] = true;
                            queue.push([nr, nc]);
                        }
                    });
                }

                // Create shape array for this component
                const shape = Array.from({ length: maxR - minR + 1 }, () => Array(maxC - minC + 1).fill(0));
                component.forEach(({ r: cellR, c: cellC }) => {
                    shape[cellR - minR][cellC - minC] = 1;
                });

                const shapeKey = cellData.type || cellData.color;
                // Preserve attacker's player color for garbage blocks
                // Check cellData.color first before falling back to COLORS lookup
                const baseColor = cellData.color || COLORS[shapeKey] || '#808080';
                const piece = {
                    x: minC,
                    y: minR,
                    shape,
                    shapeKey,
                    type: shapeKey,
                    color: baseColor,
                    pieceId: cellData.id,
                };
                if (cellData.blind > 0) piece.blindTicks = cellData.blind;
                pieces.push(piece);
            }
        }
    }

    return joinSolidRows(pieces);
}

/**
 * A solid row is one body whether its cells touch or not (solid-rows.js): the flood fill above
 * finds the runs between its gaps apart, and they are joined again here, in the place of the
 * first run found.
 * @param {Array<Object>} pieces findConnectedComponents' components, in reading order
 * @returns {Array<Object>}
 */
function joinSolidRows(pieces) {
    /** @type {Map<string, Object>} */
    let whole = null;
    const joined = [];
    for (const piece of pieces) {
        if (!isSolidRowId(piece.pieceId)) {
            joined.push(piece);
            continue;
        }
        if (!whole) whole = new Map();
        const first = whole.get(piece.pieceId);
        if (!first) {
            whole.set(piece.pieceId, piece);
            joined.push(piece);
            continue;
        }
        const x = Math.min(first.x, piece.x);
        const y = Math.min(first.y, piece.y);
        const right = Math.max(first.x + first.shape[0].length, piece.x + piece.shape[0].length);
        const bottom = Math.max(first.y + first.shape.length, piece.y + piece.shape.length);
        const shape = Array.from({ length: bottom - y }, () => Array(right - x).fill(0));
        [first, piece].forEach((part) => {
            part.shape.forEach((row, localY) => {
                row.forEach((cell, localX) => {
                    if (cell > 0) shape[part.y - y + localY][part.x - x + localX] = 1;
                });
            });
        });
        first.x = x;
        first.y = y;
        first.shape = shape;
    }
    return joined;
}

/**
 * Detects all complete lines on the board
 * @param {Array<Array>} boardData - The current board state
 * @param {number} [firstPlayableRow=HIDDEN_ROWS] - Infinity has no hidden rows
 * @returns {Array<number>} Array of Y coordinates of full lines
 */
export function detectFullLines(boardData, firstPlayableRow = HIDDEN_ROWS) {
    const fullLines = [];
    for (let y = boardData.length - 1; y >= firstPlayableRow; y--) {
        const isFull = boardData[y].every((cell) => cell !== null);
        if (isFull) {
            const hasGarbage = boardData[y].some((cell) => cell && cell.color === 'GARBAGE');
            if (hasGarbage) {
                cascadeLog(`[detectFullLines] Line ${y} is full and contains GARBAGE blocks`);
            }
            fullLines.push(y);
        }
    }
    return fullLines;
}

/**
 * Removes cleared cells without moving survivors. Fragment splitting and gravity
 * own all subsequent movement; compacting local shape rows here can overlap a
 * neighboring piece and silently discard its cells when rebuilding the board.
 * @param {Array<Object>} lockedPieces - Array of locked pieces
 * @param {Array<number>} fullLines - Y coordinates of lines to remove
 * @returns {Array<Object>} New array of pieces with cleared lines removed
 */
export function removeClearedLines(lockedPieces, fullLines) {
    const newPieces = [];

    lockedPieces.forEach((p) => {
        const newShape = p.shape.map((row, localY) => {
            const globalY = p.y + localY;
            return fullLines.includes(globalY) ? row.map(() => 0) : row;
        });

        if (newShape.some((row) => row.some((cell) => cell > 0))) {
            p.shape = newShape;
            newPieces.push(p);
        }
    });

    return newPieces;
}
