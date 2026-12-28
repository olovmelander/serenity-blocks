// @ts-check

// Wire values shared by the snapshot reader and writer. The order of the
// type and phase tables defines the byte values used by both protocols.

// Magic bytes for format identification
export const BINARY_MAGIC = 0x5342_4E45; // "SBNE" - Serenity Blocks Network Encoding
export const DELTA_MAGIC = 0x5342_4E44; // "SBND" - Serenity Blocks Network Delta
export const FORMAT_VERSION = 13; // v13 carries Hot Potato turns across elections

// Earlier versions added the snapshot sequence and garbage provenance (4),
// attacker colours (5 and 7), waiting seats (6) and blind cells (8).

// Delta Change Flags (Bitmask)
export const DELTA_FLAGS = Object.freeze({
    STATS: 1 << 0, // Score, lines, level, frags, alive
    GRID: 1 << 1, // Board grid
    PIECE: 1 << 2, // Current piece
    NEXT: 1 << 3, // Next pieces
    GARBAGE: 1 << 4, // Garbage queue
    DROPS: 1 << 5, // Drop counters
    BLIND: 1 << 6, // Hidden cells (blind attacks)
    CONTINUATION: 1 << 7, // Simulation state for a successor
});

// Cell types mapping (4 bits = 16 values)
export const CELL_TYPES = Object.freeze([
    'empty', 'I', 'O', 'T', 'S', 'Z', 'J', 'L', 'garbage', 'clean_garbage', 'ghost',
]);

// Piece types mapping (3 bits = 8 values)
export const PIECE_TYPES = Object.freeze(['I', 'O', 'T', 'S', 'Z', 'J', 'L']);

// Game phase mapping
/** @type {readonly GamePhase[]} */
export const GAME_PHASES = Object.freeze(['waiting', 'countdown', 'playing', 'finished']);

// Grid dimensions
export const GRID_COLS = 10;
export const GRID_ROWS = 24; // Including hidden rows
export const isGarbageType = (type) => type === 'GARBAGE' || type === 'CLEAN_GARBAGE'
    || type === 'garbage' || type === 'clean_garbage';
export const MAX_BINARY_PLAYERS = 8;
export const GARBAGE_ENTRY_FIXED_BYTES_V5 = 27; // v4 fixed bytes + 3-byte RGB attacker color

/** Compact attacker ID used by garbage entries. @param {string} str */
export function attackerIdHash(str) {
    let hash = 0;
    for (let i = 0; i < str.length; i++) {
        const char = str.charCodeAt(i);
        hash = ((hash << 5) - hash) + char;
        hash &= hash;
    }
    return hash >>> 0;
}
