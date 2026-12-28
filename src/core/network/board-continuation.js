// @ts-check

/**
 * Extra state for a display board that may become the host's simulation.
 * The round already supplies the seed. Cursor, level clock and stamps share a word and
 * the placement count uses another. With a fresh grid, identify the cells that
 * move together during cascade gravity. A local label suffices for each group.
 *
 * Each occupied cell uses two bits. A group can start here (0), extend from the
 * left (1) or above (2), or refer to an earlier cell by its 0..239 index (3).
 * The last case covers pieces split by a clear and the second arm of a U shape.
 */

const COLS = 10;
const ROWS = 24;
const CURSOR_LIMIT = 233280; // seededRandom in utils/helpers.js

/** @param {PackedPlayerSnapshotV7} player */
function hasCursor(player) {
    return Number.isInteger(player.pieceCursor) && player.pieceCursor >= 0 && player.pieceCursor < CURSOR_LIMIT;
}

/**
 * @param {PackedPlayerSnapshotV7} current
 * @param {PackedPlayerSnapshotV7} base
 * @param {boolean} gridChanged
 */
export function continuationChanged(current, base, gridChanged) {
    if (!hasCursor(current)) return hasCursor(base);
    return gridChanged || current.pieceCursor !== base.pieceCursor
        || current.linesUntilNextLevel !== base.linesUntilNextLevel
        || current.piecesPlaced !== base.piecesPlaced || current.crowdStamps !== base.crowdStamps;
}

/**
 * @param {DataView} view
 * @param {number} start
 * @param {PackedPlayerSnapshotV7} player
 * @param {boolean} withGrid
 * @param {(cell: BoardCell) => number} cellType Occupancy must match the packed grid.
 */
export function writeContinuation(view, start, player, withGrid, cellType) {
    let offset = start;
    if (!hasCursor(player)) {
        view.setUint8(offset, 0);
        return offset + 1;
    }
    view.setUint8(offset++, 1);
    // Bits 0–17 hold the RNG. The four above it hold the 15-line clock.
    // Remaining lines reset on a respawn even when the lifetime total stays.
    const left = player.linesUntilNextLevel || 0;
    view.setUint32(offset, player.pieceCursor | ((left & 15) << 18) | ((player.crowdStamps || 0) << 24), true);
    view.setUint32(offset + 4, player.piecesPlaced || 0, true);
    offset += 8;
    return withGrid ? writeGroups(view, offset, player.grid, cellType) : offset;
}

/**
 * @param {DataView} view
 * @param {number} start
 * @param {PackedPlayerSnapshotV7['grid']} grid
 * @param {(cell: BoardCell) => number} cellType
 */
export function writeGroups(view, start, grid, cellType) {
    let offset = start;
    const first = new Map();
    let control = 0;
    let shift = 0;
    for (let y = 0; y < ROWS; y++) {
        const row = grid[y];
        for (let x = 0; x < COLS; x++) {
            const cell = row[x];
            if (!cell || !cellType(cell)) continue;
            if (shift === 0) {
                control = offset++;
                view.setUint8(control, 0);
            }
            const { id } = cell;
            if (id != null && first.has(id)) {
                let code = 3;
                if (row[x - 1]?.id === id && row[x - 1].type === cell.type) code = 1;
                else if (grid[y - 1]?.[x]?.id === id && grid[y - 1][x].type === cell.type) code = 2;
                else {
                    const index = first.get(id);
                    const source = grid[Math.floor(index / COLS)][index % COLS];
                    if (source.type === cell.type) view.setUint8(offset++, index);
                    else code = 0;
                }
                view.setUint8(control, view.getUint8(control) | (code << shift));
            } else if (id != null) {
                first.set(id, y * COLS + x);
            }
            shift = (shift + 2) % 8;
        }
    }
    return offset;
}

/** @param {DataView} view @param {number} offset */
function byte(view, offset) {
    if (offset >= view.byteLength) throw new Error('Malformed binary snapshot: truncated continuation');
    return view.getUint8(offset);
}

/**
 * Rebuild labels only on a newly decoded grid. A shared keyframe is immutable.
 * @param {DataView} view
 * @param {number} start
 * @param {Pick<PackedPlayerSnapshotV7, 'grid'|'pieceCursor'|'piecesPlaced'|'crowdStamps'|'linesUntilNextLevel'>} player
 * @param {boolean} withGrid
 */
export function readContinuation(view, start, player, withGrid) {
    let offset = start;
    const tag = byte(view, offset++);
    if (tag === 0) {
        delete player.pieceCursor;
        delete player.linesUntilNextLevel;
        delete player.piecesPlaced;
        delete player.crowdStamps;
        return offset;
    }
    if (tag !== 1 || offset + 8 > view.byteLength) {
        throw new Error('Malformed binary snapshot: invalid continuation');
    }
    const word = view.getUint32(offset, true);
    const cursor = word & 0x3FFFF;
    if ((word & 0xC00000) || cursor >= CURSOR_LIMIT) throw new Error('Malformed binary snapshot: invalid piece cursor');
    player.pieceCursor = cursor;
    player.linesUntilNextLevel = ((word >>> 18) & 15) || undefined;
    player.crowdStamps = view.getUint8(offset + 3);
    player.piecesPlaced = view.getUint32(offset + 4, true);
    offset += 8;
    return withGrid ? readGroups(view, offset, player.grid) : offset;
}

/**
 * @param {DataView} view
 * @param {number} start
 * @param {PackedPlayerSnapshotV7['grid']} grid
 */
export function readGroups(view, start, grid) {
    let offset = start;
    let shift = 0;
    let control = 0;
    for (let y = 0; y < ROWS; y++) {
        const row = grid[y];
        for (let x = 0; x < COLS; x++) {
            const cell = row[x];
            if (!cell) continue;
            if (shift === 0) control = byte(view, offset++);
            const code = (control >> shift) & 3;
            shift = (shift + 2) % 8;
            if (code === 0) {
                cell.id = `grid-${y}-${x}`;
                continue;
            }
            let source;
            if (code === 1) source = row[x - 1];
            else if (code === 2) source = grid[y - 1]?.[x];
            else {
                const index = byte(view, offset++);
                source = grid[Math.floor(index / COLS)]?.[index % COLS];
            }
            if (!source?.id || source.type !== cell.type) {
                throw new Error('Malformed binary snapshot: invalid cell group');
            }
            cell.id = source.id;
        }
    }
    return offset;
}
