/**
 * Shared cascade primitives (plan §5.2).
 *
 * These functions are the deterministic core both cascade paths execute:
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
import {
    COLS, COLORS, HIDDEN_ROWS, ROWS,
} from './constants.js';
import { rebuildBoardGridFromPieces, updatePiecePositionInGrid } from './board.js';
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

function canFallOneRow(piece, grid) {
    let occupied = false;
    for (let y = piece.shape.length - 1; y >= 0; y--) {
        const row = piece.shape[y];
        const below = piece.y + y + 1;
        for (let x = 0; x < row.length; x++) {
            if (!(row[x] > 0)) continue;
            occupied = true;
            if (below >= grid.length) return false;
            const column = piece.x + x;
            if (below >= 0 && grid[below][column] !== null && !isPartOfPiece(column, below, piece)) {
                return false;
            }
        }
    }
    // An empty fragment can never collide with the floor.
    return occupied;
}

function markFallenCells(piece, placementGrid) {
    // The animation API also accepts a caller-owned boolean matrix.
    if (placementGrid instanceof Uint16Array) {
        for (let y = 0; y < piece.shape.length; y++) {
            const row = piece.y + y;
            if (row >= 0 && row < placementGrid.length) placementGrid[row] |= occupiedColumns(piece, y);
        }
        return;
    }
    for (let y = 0; y < piece.shape.length; y++) {
        const target = placementGrid[piece.y + y];
        if (!target) continue;
        const row = piece.shape[y];
        for (let x = 0; x < row.length; x++) {
            const column = piece.x + x;
            if (row[x] > 0 && column >= 0 && column < target.length) target[column] = true;
        }
    }
}

function occupiedColumns(piece, y) {
    const row = piece.shape[y];
    let mask = 0;
    for (let x = 0; x < row.length; x++) {
        if (row[x] > 0) mask |= 1 << (piece.x + x);
    }
    return mask;
}

function filledColumns(row) {
    let mask = 0;
    for (let x = 0; x < COLS; x++) {
        if (row[x]) mask |= 1 << x;
    }
    return mask;
}

/**
 * One movement history per lock. Track ten columns per row internally.
 * The display, attack and replay contracts still use boolean arrays.
 */
export class CascadeHoles {
    constructor(height, footprint) {
        this.moved = new Uint16Array(height);
        this.beforeFall = null;
        for (const cell of footprint || []) {
            const x = Math.floor(cell.x);
            const y = Math.floor(cell.y);
            if (y >= 0 && y < height && x >= 0 && x < COLS) this.moved[y] |= 1 << x;
        }
    }

    beginFall(board) {
        this.moved.fill(0);
        if (!this.beforeFall) this.beforeFall = new Uint16Array(board.length);
        for (let y = 0; y < board.length; y++) this.beforeFall[y] = filledColumns(board[y]);
    }

    // The first wave uses the lock footprint, then manual columns.
    // Later waves use every cell traversed, then newly occupied cells.
    capture(lines, board, manualColumns) {
        const masks = [];
        let merged = 0;
        for (const y of lines) {
            let holes = this.moved[y];
            if (!holes && !this.beforeFall && manualColumns.length) {
                for (const column of manualColumns) {
                    // Preserve valid numeric array keys without rounding a fractional key to another hole.
                    const x = Number(column);
                    if (Number.isInteger(x) && x >= 0 && x < COLS && String(x) === String(column)) holes |= 1 << x;
                }
            } else if (!holes) {
                if (this.beforeFall) holes = filledColumns(board[y]) & ~this.beforeFall[y];
                if (!holes) holes = 1 << Math.floor(COLS / 2);
            }
            const mask = new Array(COLS);
            for (let x = 0; x < COLS; x++) mask[x] = Boolean(holes & (1 << x));
            masks.push(mask);
            merged |= holes;
        }
        const columns = [];
        for (let x = 0; x < COLS; x++) {
            if (merged & (1 << x)) columns.push(x);
        }
        return { masks, columns };
    }
}

// Only the floor and fragments it permanently supports can be skipped.
// Being blocked for one step proves nothing about the next. In particular,
// a shelf's support may move later in this very pass. Column masks track
// the actual cells, since separate fragments can share a piece ID.
function skipSupportedFragments(ordered, height) {
    const fixed = new Uint16Array(height + 1);
    fixed[height] = (1 << COLS) - 1;
    let kept = 0;
    for (const piece of ordered) {
        let supported = false;
        for (let y = piece.shape.length - 1; y >= 0; y--) {
            const below = fixed[piece.y + y + 1];
            if (below && (below & occupiedColumns(piece, y))) {
                supported = true;
                break;
            }
        }
        if (supported) {
            for (let y = 0; y < piece.shape.length; y++) {
                if (piece.y + y >= 0) fixed[piece.y + y] |= occupiedColumns(piece, y);
            }
        } else {
            ordered[kept++] = piece;
        }
    }
    ordered.length = kept;
}

/**
 * Sort once for the whole wave. Later fragments see earlier moves in
 * the same step, even when their relative heights change. The caller
 * owns the pacing and any callbacks between steps.
 * @returns {() => boolean} Advance one row and report whether anything fell.
 */
export function createGravityStep(pieces, grid, placementGrid) {
    const ordered = [...pieces].sort((a, b) => b.y + b.shape.length - (a.y + a.shape.length));
    let steps = 0;
    return () => {
        // Avoid allocating a support map for short falls or standard wells.
        if (steps === 3 && grid.length > ROWS + HIDDEN_ROWS && ordered.length > 1) {
            skipSupportedFragments(ordered, grid.length);
        }
        let moved = false;
        for (const piece of ordered) {
            if (!canFallOneRow(piece, grid)) continue;
            const oldY = piece.y;
            piece.y++;
            if (placementGrid) markFallenCells(piece, placementGrid);
            updatePiecePositionInGrid(piece, oldY, grid);
            moved = true;
        }
        steps++;
        return moved;
    };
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

const NEIGHBORS = [[-1, 0], [1, 0], [0, -1], [0, 1]];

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
    if (!boardData.length) return [];
    const height = boardData.length;
    const width = boardData[0].length;
    const pieces = [];
    // One workspace per split. Retain the visited cell indices in the queue
    // until the shape is built, then reuse it for the next component.
    const visited = new Uint8Array(height * width);
    const queue = new Uint32Array(height * width);

    for (let r = 0; r < height; r++) {
        for (let c = 0; c < width; c++) {
            const start = r * width + c;
            const cellData = boardData[r][c];
            if (cellData === null || visited[start]) continue;
            visited[start] = 1;
            queue[0] = start;
            let count = 1;
            let minR = r;
            let maxR = r;
            let minC = c;
            let maxC = c;

            for (let head = 0; head < count; head++) {
                const row = Math.floor(queue[head] / width);
                const col = queue[head] % width;
                minR = Math.min(minR, row);
                maxR = Math.max(maxR, row);
                minC = Math.min(minC, col);
                maxC = Math.max(maxC, col);

                for (const [dr, dc] of NEIGHBORS) {
                    const nr = row + dr;
                    const nc = col + dc;
                    if (nr < 0 || nr >= height || nc < 0 || nc >= width) continue;
                    const index = nr * width + nc;
                    if (visited[index]) continue;
                    const neighbor = boardData[nr][nc];
                    if (neighbor !== null && neighbor.id === cellData.id
                        && (neighbor.blind || 0) === (cellData.blind || 0)) {
                        visited[index] = 1;
                        queue[count++] = index;
                    }
                }
            }

            const shape = new Array(maxR - minR + 1);
            for (let y = 0; y < shape.length; y++) shape[y] = Array(maxC - minC + 1).fill(0);
            for (let i = 0; i < count; i++) {
                shape[Math.floor(queue[i] / width) - minR][(queue[i] % width) - minC] = 1;
            }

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
