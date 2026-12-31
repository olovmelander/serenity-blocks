// @ts-check

import { writeMatchContinuation } from './match-continuation.js';
import { continuationChanged, writeContinuation } from './board-continuation.js';
import { COLORS } from '../constants.js';
import { sameBlindCells } from '../blind.js';
import { BinaryDecoder } from './binary-decoder.js';
import {
    attackerIdHash, BINARY_MAGIC, CELL_TYPES, DELTA_FLAGS, DELTA_MAGIC, FORMAT_VERSION, GAME_PHASES,
    GARBAGE_ENTRY_FIXED_BYTES_V5, GRID_COLS, GRID_ROWS, isGarbageType, MAX_BINARY_PLAYERS, PIECE_TYPES,
} from './binary-snapshot-format.js';

// Stable public entry point for both directions and the match compatibility pin.
export { BinaryDecoder, BINARY_MAGIC, FORMAT_VERSION as BINARY_BODY_FORMAT_VERSION };

const CELL_TYPE_MAP = new Map(CELL_TYPES.map((type, i) => [type, i]));
CELL_TYPE_MAP.set('GARBAGE', CELL_TYPE_MAP.get('garbage'));
CELL_TYPE_MAP.set('CLEAN_GARBAGE', CELL_TYPE_MAP.get('clean_garbage'));

const PIECE_TYPE_MAP = new Map(PIECE_TYPES.map((type, i) => [type, i + 1])); // 0 = no piece
const GAME_PHASE_MAP = new Map(GAME_PHASES.map((phase, i) => [phase, i]));

const DEFAULT_GARBAGE_COLOR = COLORS.GARBAGE || '#808080';
// Header, then room for each well and heavy queues with per-row provenance.
const snapshotCapacity = (playerCount) => 64 + playerCount * 8192;

/**
 * Binary Encoder for game state snapshots
 */
export class BinaryEncoder {
    constructor() {
        this.debugMode = typeof window !== 'undefined'
            && window.__DEBUG_JSON_SNAPSHOTS__ === true;

        /** @type {DataView<ArrayBuffer>|null} */
        this._writer = null;
        /** @type {TextEncoder|null} */
        this._textEncoder = null;
    }

    /** @param {number} playerCount */
    _takeWriter(playerCount) {
        const capacity = snapshotCapacity(playerCount);
        const view = this._writer;
        // A nested encode needs its own buffer. A failed encode discards its writer.
        this._writer = null;
        return view?.byteLength === capacity ? view : new DataView(new ArrayBuffer(capacity));
    }

    /** @param {DataView<ArrayBuffer>} view @param {number} offset */
    _finishPacket(view, offset) {
        // Queued sends own their bytes. Only the scratch space is reusable.
        const packet = view.buffer.slice(0, offset);
        if (view.byteLength <= snapshotCapacity(MAX_BINARY_PLAYERS)) this._writer = view;
        return packet;
    }

    /**
     * Encode a full game state snapshot to binary
     * @param {BinaryStateSnapshotV7} snapshot - The snapshot from buildStateSnapshot()
     * @returns {ArrayBuffer} Binary encoded snapshot
     */
    encodeSnapshot(snapshot) {
        if (this.debugMode) {
            // Debug mode: return JSON for readable output
            return this._encodeAsJson(snapshot);
        }

        const players = snapshot.players || [];
        const playerCount = players.length;

        const view = this._takeWriter(playerCount);
        const { buffer } = view;
        let offset = 0;

        // === HEADER (20 bytes) ===
        view.setUint32(offset, BINARY_MAGIC, false); offset += 4; // Big-endian magic
        view.setUint8(offset++, FORMAT_VERSION);
        view.setUint8(offset++, playerCount);
        view.setUint8(offset++, GAME_PHASE_MAP.get(snapshot.gamePhase) || 0);
        view.setUint8(offset++, 0); // Reserved byte for alignment
        view.setUint32(offset, snapshot.tick || 0, true); offset += 4; // Little-endian tick
        view.setUint32(offset, snapshot.simTick || snapshot.tick || 0, true); offset += 4;
        view.setUint32(offset, snapshot.snapshotSeq || snapshot.tick || 0, true); offset += 4;

        // === PLAYER DATA ===
        for (const player of players) {
            offset = this._encodePlayer(buffer, view, offset, player);
        }

        // === WINNER (if any) ===
        if (snapshot.winner) {
            view.setUint8(offset++, 1); // Has winner
            offset = this._writeString(buffer, view, offset, snapshot.winner.steamId || '');
            offset = this._writeString(buffer, view, offset, snapshot.winner.name || '');
        } else {
            view.setUint8(offset++, 0); // No winner
        }

        offset = writeMatchContinuation(view, offset, this, snapshot);
        return this._finishPacket(view, offset);
    }

    /**
     * Encode a delta snapshot relative to a baseline
     * Returns NULL if delta is not possible (e.g. player list changed)
     * @param {BinaryStateSnapshotV7} current
     * @param {BinaryStateSnapshotV7} baseline
     * @returns {ArrayBuffer|null}
     */
    encodeDeltaSnapshot(current, baseline) {
        if (!baseline || !current) return null;

        // 1. Validation: Player list must be identical for index-based delta
        if (current.players.length !== baseline.players.length) return null;

        // Sort both to ensure order matches (deterministic)
        // Note: Assuming input arrays are already sorted or consistently ordered by steamId
        // We do a quick check of SteamIDs to verify match
        for (let i = 0; i < current.players.length; i++) {
            if (current.players[i].steamId !== baseline.players[i].steamId) {
                return null; // Player mismatch, force full snapshot
            }
        }

        const playerCount = current.players.length;
        const view = this._takeWriter(playerCount);
        const { buffer } = view;
        let offset = 0;

        // === HEADER (24 bytes) ===
        view.setUint32(offset, DELTA_MAGIC, false); offset += 4;
        view.setUint8(offset++, FORMAT_VERSION);
        view.setUint8(offset++, playerCount);
        view.setUint8(offset++, GAME_PHASE_MAP.get(current.gamePhase) || 0);
        view.setUint8(offset++, 0); // Reserved
        view.setUint32(offset, current.tick || 0, true); offset += 4;
        view.setUint32(offset, current.simTick || current.tick || 0, true); offset += 4;
        view.setUint32(offset, current.snapshotSeq || current.tick || 0, true); offset += 4;
        view.setUint32(offset, baseline.tick || 0, true); offset += 4; // Baseline tick ref

        // === PLAYER DELTAS ===
        for (let i = 0; i < playerCount; i++) {
            offset = this._encodePlayerDelta(buffer, view, offset, current.players[i], baseline.players[i]);
        }

        // === WINNER (if changed) ===
        // Simple strategy: Always write winner if present, as it's rare/final
        if (current.winner) {
            view.setUint8(offset++, 1);
            offset = this._writeString(buffer, view, offset, current.winner.steamId || '');
            offset = this._writeString(buffer, view, offset, current.winner.name || '');
        } else {
            view.setUint8(offset++, 0);
        }

        offset = writeMatchContinuation(view, offset, this, current, baseline);
        return this._finishPacket(view, offset);
    }

    /**
     * Encode a single player's delta.
     * @param {ArrayBuffer} buffer
     * @param {DataView} view
     * @param {number} start
     * @param {PackedPlayerSnapshotV7} current
     * @param {PackedPlayerSnapshotV7} baseline
     * @returns {number}
     */
    _encodePlayerDelta(buffer, view, start, current, baseline) {
        let offset = start;
        // Calculate Change Mask
        let mask = 0;

        // Stats check
        if (current.score !== baseline.score
            || current.lines !== baseline.lines
            || current.level !== baseline.level
            || current.frags !== baseline.frags
            || current.isAlive !== baseline.isAlive
            || (current.awaitingSpawn === true) !== (baseline.awaitingSpawn === true)
            || current.garbagePending !== baseline.garbagePending) {
            mask |= DELTA_FLAGS.STATS;
        }

        // Drop state check
        if (current.dropCounter !== baseline.dropCounter
            || current.dropInterval !== baseline.dropInterval) {
            mask |= DELTA_FLAGS.DROPS;
        }

        // Piece check (simple prop check)
        // We use JSON stringify for deep object check if needed, or prop-by-prop
        // Prop-by-prop is faster
        if (this._pieceChanged(current.currentPiece, baseline.currentPiece)) {
            mask |= DELTA_FLAGS.PIECE;
        }

        // Next pieces check
        // Check lengths first, then types
        if (this._nextPiecesChanged(current.nextPieces, baseline.nextPieces)) {
            mask |= DELTA_FLAGS.NEXT;
        }

        if (this._garbageChanged(current.garbageEntries, baseline.garbageEntries)) {
            mask |= DELTA_FLAGS.GARBAGE;
        }

        // Grid check
        // This is the expensive one. We only check if grid ref changed?
        // No, in JS refs are constant often. Need content check.
        // Optimization: host usually knows if grid is dirty.
        // But here we are purely data-driven.
        // Let's assume if Stats.lines changed, grid changed.
        // What about moving pieces locking?
        // We simply compare the 120 bytes?
        // Actually, we can just *always* send grid if Piece Changed? No.
        // Let's do a fast cell comparison.
        if (this._gridChanged(current.grid, baseline.grid)) {
            mask |= DELTA_FLAGS.GRID;
        }

        // Hidden cells: sent when a cell's blind time or the waiting piece blind changed (the
        // clock alone rides along then, it never forces a send).
        if (!sameBlindCells(current.blind, baseline.blind)) {
            mask |= DELTA_FLAGS.BLIND;
        }

        if (continuationChanged(current, baseline, Boolean(mask & DELTA_FLAGS.GRID))) {
            mask |= DELTA_FLAGS.CONTINUATION;
        }

        // Write Mask
        view.setUint8(offset++, mask);

        // Write Changed Fields
        if (mask & DELTA_FLAGS.STATS) {
            view.setUint32(offset, current.score || 0, true); offset += 4;
            view.setUint16(offset, current.lines || 0, true); offset += 2;
            view.setUint8(offset++, current.level || 1);
            view.setUint16(offset, current.frags || 0, true); offset += 2;
            view.setUint8(offset++, current.isAlive ? 1 : 0);
            view.setUint8(offset++, Math.min(current.garbagePending || 0, 255));
            // v6: awaitingSpawn (late joiner ≠ eliminated)
            view.setUint8(offset++, current.awaitingSpawn ? 1 : 0);
        }

        if (mask & DELTA_FLAGS.DROPS) {
            view.setUint16(offset, Math.min(current.dropCounter || 0, 65535), true); offset += 2;
            view.setUint16(offset, Math.min(current.dropInterval || 1000, 65535), true); offset += 2;
        }

        if (mask & DELTA_FLAGS.GRID) {
            offset = this._encodeGrid(buffer, view, offset, current.grid);
            // v7: garbage row colors ride with the grid (they change together).
            offset = this._encodeGarbageRowColors(buffer, view, offset, current.grid);
        }

        if (mask & DELTA_FLAGS.PIECE) {
            offset = this._encodePiece(buffer, view, offset, current.currentPiece);
        }

        if (mask & DELTA_FLAGS.NEXT) {
            const nextPieces = current.nextPieces || [];
            view.setUint8(offset++, nextPieces.length);
            for (const piece of nextPieces) {
                const typeIndex = PIECE_TYPE_MAP.get(piece) || 0;
                view.setUint8(offset++, typeIndex);
            }
        }

        if (mask & DELTA_FLAGS.GARBAGE) {
            const garbageEntries = current.garbageEntries || [];
            view.setUint8(offset++, Math.min(garbageEntries.length, 255));
            for (let i = 0; i < Math.min(garbageEntries.length, 255); i++) {
                offset = this._encodeGarbageEntry(buffer, view, offset, garbageEntries[i]);
            }
        }

        if (mask & DELTA_FLAGS.CONTINUATION) {
            offset = writeContinuation(view, offset, current, Boolean(mask & DELTA_FLAGS.GRID), this._getCellType);
        }

        if (mask & DELTA_FLAGS.BLIND) {
            offset = this._encodeBlind(view, offset, current.blind);
        }

        return offset;
    }

    _pieceChanged(p1, p2) {
        if (p1 === p2) return false;
        if (!p1 || !p2) return true; // One is null
        return p1.x !== p2.x || p1.y !== p2.y || p1.rotation !== p2.rotation || p1.type !== p2.type;
    }

    /**
     * Match the fields written by _encodeGarbageEntry. Queue order matters,
     * but local metadata such as clearSummary never travels in this packet.
     * @param {GarbageEntrySnapshot[]} entries
     * @param {GarbageEntrySnapshot[]} base
     */
    _garbageChanged(entries, base) {
        if (entries === base) return false;
        if (entries?.length !== base?.length) return true;
        if (!entries?.length) return false;
        for (let i = 0; i < entries.length; i++) {
            const a = entries[i];
            const b = base[i];
            if (a === b) continue;
            if (!a || !b || a.type !== b.type || a.attackerId !== b.attackerId
                || a.attackSeq !== b.attackSeq || a.attackId !== b.attackId || a.lineIndex !== b.lineIndex
                || a.holeMask !== b.holeMask || a.variant !== b.variant || a.isLastInBurst !== b.isLastInBurst
                || a.ticks !== b.ticks || a.color !== b.color || a.createdSimTick !== b.createdSimTick
                || a.sourceSimTick !== b.sourceSimTick || a.sourceLockSeq !== b.sourceLockSeq
                || a.applyAfterLockSeq !== b.applyAfterLockSeq) return true;
        }
        return false;
    }

    _nextPiecesChanged(n1, n2) {
        if (n1 === n2) return false;
        if (!n1 || !n2) return true;
        if (n1.length !== n2.length) return true;
        for (let i = 0; i < n1.length; i++) {
            const t1 = n1[i]?.type || n1[i];
            const t2 = n2[i]?.type || n2[i];
            if (t1 !== t2) return true;
        }
        return false;
    }

    _gridChanged(g1, g2) {
        if (g1 === g2) return false;
        if (!g1 || !g2) return true;
        // Sample a few rows? No, safety first.
        // Grid is 10x24. Iterate cells.
        for (let y = 0; y < GRID_ROWS; y++) {
            const r1 = g1[y];
            const r2 = g2[y];
            if (!r1 || !r2) return true;
            for (let x = 0; x < GRID_COLS; x++) {
                const left = r1[x];
                const right = r2[x];
                if (left === right) continue;
                const type = left?.type || left?.shapeKey;
                if (type !== (right?.type || right?.shapeKey) || left?.id !== right?.id) return true;
                if (isGarbageType(type)
                    && (left.color || DEFAULT_GARBAGE_COLOR) !== (right.color || DEFAULT_GARBAGE_COLOR)) return true;
            }
        }
        return false;
    }

    /**
     * Encode a single player's state.
     * @param {ArrayBuffer} buffer
     * @param {DataView} view
     * @param {number} start
     * @param {PackedPlayerSnapshotV7} player
     * @returns {number}
     */
    _encodePlayer(buffer, view, start, player) {
        let offset = start;
        // Ensure buffer is large enough
        if (offset + 300 > buffer.byteLength) {
            throw new Error('Buffer overflow in player encoding');
        }

        // === PLAYER IDENTITY (variable length) ===
        offset = this._writeString(buffer, view, offset, player.steamId || '');
        offset = this._writeString(buffer, view, offset, player.name || '');
        offset = this._writeString(buffer, view, offset, player.color || '#ffffff');

        // === STATS (12 bytes) ===
        view.setUint32(offset, player.score || 0, true); offset += 4;
        view.setUint16(offset, player.lines || 0, true); offset += 2;
        view.setUint8(offset++, player.level || 1);
        view.setUint16(offset, player.frags || 0, true); offset += 2;
        view.setUint8(offset++, player.isAlive ? 1 : 0);
        view.setUint8(offset++, Math.min(player.garbagePending || 0, 255));
        // v6: late joiner WAITING to spawn (isAlive:false but NOT eliminated). Stripping this
        // is what made late joiners render as ELIMINATED+skull on opponents' mini-boards.
        view.setUint8(offset++, player.awaitingSpawn ? 1 : 0);

        // === DROP STATE (4 bytes) ===
        view.setUint16(offset, Math.min(player.dropCounter || 0, 65535), true); offset += 2;
        view.setUint16(offset, Math.min(player.dropInterval || 1000, 65535), true); offset += 2;

        // === GRID (first occupied row, then 2 cells per byte) ===
        offset = this._encodeGrid(buffer, view, offset, player.grid);

        // === GARBAGE ROW COLORS (v7+, variable: 1 + count*4 bytes) ===
        offset = this._encodeGarbageRowColors(buffer, view, offset, player.grid);

        // === CURRENT PIECE (5 bytes) ===
        offset = this._encodePiece(buffer, view, offset, player.currentPiece);

        // === NEXT PIECES (variable, typically 5-7 pieces) ===
        const nextPieces = player.nextPieces || [];
        view.setUint8(offset++, nextPieces.length);
        for (const piece of nextPieces) {
            const typeIndex = PIECE_TYPE_MAP.get(piece) || 0;
            view.setUint8(offset++, typeIndex);
        }

        // === GARBAGE ENTRIES (variable length) ===
        const garbageEntries = player.garbageEntries || [];
        view.setUint8(offset++, Math.min(garbageEntries.length, 255));
        for (let i = 0; i < Math.min(garbageEntries.length, 255); i++) {
            offset = this._encodeGarbageEntry(buffer, view, offset, garbageEntries[i]);
        }

        // v9 replaces the reserved locked-piece count with the continuation tag.
        offset = writeContinuation(view, offset, player, true, this._getCellType);

        // === HIDDEN CELLS (v8, 4 + 2 bytes per hidden cell) ===
        offset = this._encodeBlind(view, offset, player.blind);

        return offset;
    }

    /**
     * One byte says how many empty rows precede the stack, including the
     * hidden area. Only the remaining rows cost five bytes each.
     */
    _encodeGrid(buffer, view, offset, grid) {
        let start = 0;
        while (start < GRID_ROWS && !grid?.[start]?.some(Boolean)) start++;
        view.setUint8(offset, start);
        let byteIndex = 1;
        for (let y = start; y < GRID_ROWS; y++) {
            const row = grid[y] || [];
            for (let x = 0; x < GRID_COLS; x += 2) {
                const cell1 = this._getCellType(row[x]);
                const cell2 = this._getCellType(row[x + 1]);
                view.setUint8(offset + byteIndex, (cell1 << 4) | cell2);
                byteIndex++;
            }
        }

        return offset + byteIndex;
    }

    /**
     * Gravity can mix attackers on one row. Keep v7's four bytes per coloured
     * row and use previously unused row indices 24..239 for changes from x=1..9.
     * Each change colours the rest of that row until the next change. Older
     * readers skip indices beyond the grid, so their next field stays aligned.
     * At most one record per cell (240), which fits the original count byte.
     */
    _encodeGarbageRowColors(buffer, view, start, grid) {
        let offset = start;
        const countOffset = offset++;
        let count = 0;
        for (let y = 0; y < GRID_ROWS; y++) {
            const row = grid?.[y];
            if (!row) continue;
            let previous = DEFAULT_GARBAGE_COLOR;
            let first = true;
            for (let x = 0; x < GRID_COLS; x++) {
                const cell = row[x];
                if (!cell || !isGarbageType(cell.type || cell.shapeKey)) continue;
                const color = cell.color || DEFAULT_GARBAGE_COLOR;
                if (color !== previous) {
                    const index = first ? y : GRID_ROWS + y * (GRID_COLS - 1) + x - 1;
                    view.setUint8(offset++, index);
                    offset = this._writeColorRGB(view, offset, color);
                    count++;
                    previous = color;
                }
                first = false;
            }
        }
        view.setUint8(countOffset, count);
        return offset;
    }

    /**
     * Get cell type index (0-15)
     */
    _getCellType(cell) {
        if (!cell) return 0; // empty
        const rawType = cell.type || cell.shapeKey || cell.color || 'empty';
        const type = typeof rawType === 'string' ? rawType : 'empty';
        return CELL_TYPE_MAP.get(type) || CELL_TYPE_MAP.get(type.toLowerCase()) || 0;
    }

    /**
     * Encode a piece (5 bytes)
     */
    _encodePiece(buffer, view, start, piece) {
        let offset = start;
        if (!piece) {
            // No current piece
            view.setUint8(offset++, 0); // type = 0 (no piece)
            view.setUint8(offset++, 0); // x
            view.setUint8(offset++, 0); // y
            view.setUint8(offset++, 0); // rotation
            view.setUint8(offset++, 0); // reserved
            return offset;
        }

        const typeIndex = PIECE_TYPE_MAP.get(piece.type) || 0;
        view.setUint8(offset++, typeIndex);
        view.setUint8(offset++, piece.x !== undefined ? piece.x + 128 : 128); // Offset for negative values
        view.setUint8(offset++, piece.y !== undefined ? piece.y + 128 : 128);
        view.setUint8(offset++, piece.rotation || 0);
        view.setUint8(offset++, 0); // Reserved

        return offset;
    }

    /**
     * v8: a board's hidden cells (core/blind.js captureBlindSnapshot). Layout: blind clock
     * (uint16, 1/256 ms), the piece blind waiting for the piece in play (uint8), the count of
     * hidden cells (uint8), then per cell its index y * 10 + x (uint8) and blind ticks (uint8).
     */
    _encodeBlind(view, offset, blind) {
        const source = blind || {};
        const clock = Math.min(65535, Math.max(0, Math.round((Number(source.clockMs) || 0) * 256)));
        const pieceTicks = this._clampUint(source.pieceTicks, 255);
        const cells = (Array.isArray(source.cells) ? source.cells : [])
            .filter((cell) => Array.isArray(cell)
                && Number.isInteger(cell[0]) && cell[0] >= 0 && cell[0] < GRID_ROWS * GRID_COLS
                && Number(cell[1]) > 0)
            .slice(0, GRID_ROWS * GRID_COLS);

        view.setUint16(offset, clock, true);
        view.setUint8(offset + 2, pieceTicks);
        view.setUint8(offset + 3, cells.length);
        cells.forEach(([index, ticks], i) => {
            view.setUint8(offset + 4 + i * 2, index);
            view.setUint8(offset + 5 + i * 2, this._clampUint(ticks, 255));
        });
        return offset + 4 + cells.length * 2;
    }

    _clampUint(value, max = 0xFFFFFFFF) {
        const n = Number(value);
        if (!Number.isFinite(n) || n <= 0) return 0;
        return Math.min(max, Math.floor(n));
    }

    _attackSeqFromEntry(entry = {}) {
        if (entry.attackSeq != null) return this._clampUint(entry.attackSeq);
        if (typeof entry.attackId === 'number') return this._clampUint(entry.attackId);
        if (typeof entry.attackId === 'string') {
            const match = entry.attackId.match(/(\d+)(?!.*\d)/);
            if (match) return this._clampUint(match[1]);
        }
        return 0;
    }

    /**
     * Encode a garbage entry (v4: 24 bytes, v3 legacy: 7 bytes).
     * @param {ArrayBuffer} buffer
     * @param {DataView} view
     * @param {number} start
     * @param {GarbageEntrySnapshot|null|undefined} entry
     * @returns {number}
     */
    _encodeGarbageEntry(buffer, view, start, entry) {
        let offset = start;
        if (!entry) {
            for (let i = 0; i < GARBAGE_ENTRY_FIXED_BYTES_V5; i++) view.setUint8(offset + i, 0);
            return this._writeString(buffer, view, offset + GARBAGE_ENTRY_FIXED_BYTES_V5, '');
        }

        // Type byte packs flags into its spare bits (the board is 10 columns, so the
        // hole mask needs 10 bits — the low 8 go in their own byte below, the high 2
        // ride here; previously they were truncated, garbling garbage on peer
        // victims). Bits: [0-1]=type, [2-3]=holeMask>>8, [4]=variant 'clean', [5]=isLastInBurst.
        let typeVal = 3; // 0 = line, 1 = blind, 2 = full_blind, 3 = other
        if (entry.type === 'line') typeVal = 0;
        else if (entry.type === 'blind') typeVal = 1;
        else if (entry.type === 'full_blind') typeVal = 2;
        const holeMask = entry.holeMask || 0;
        const holeHi = (holeMask >> 8) & 0x03;
        const variantBit = entry.variant === 'clean' ? 1 : 0;
        const lastBit = entry.isLastInBurst ? 1 : 0;
        view.setUint8(offset++, (typeVal & 0x03) | (holeHi << 2) | (variantBit << 4) | (lastBit << 5));

        // Attacker ID hash (4 bytes) - Use simple hash for compact encoding
        const attackerHash = attackerIdHash(entry.attackerId || '');
        view.setUint32(offset, attackerHash, true); offset += 4;

        // Hole mask low 8 bits (the high 2 are in the type byte above).
        view.setUint8(offset++, holeMask & 0xFF);

        // Blind ticks (1 byte): a blind piece's or a full blind's time (v8); 0 for rows.
        view.setUint8(offset++, this._clampUint(entry.ticks, 255));

        view.setUint32(offset, this._attackSeqFromEntry(entry), true); offset += 4;
        view.setUint8(offset++, this._clampUint(entry.lineIndex, 255));
        view.setUint32(offset, this._clampUint(entry.createdSimTick), true); offset += 4;
        view.setUint32(offset, this._clampUint(entry.sourceSimTick), true); offset += 4;
        view.setUint16(offset, this._clampUint(entry.sourceLockSeq, 65535), true); offset += 2;
        view.setUint16(offset, this._clampUint(entry.applyAfterLockSeq, 65535), true); offset += 2;

        // v5: attacker color as 3-byte RGB so each victim's garbage rows render in the
        // sender's player color (matching local MP) instead of a uniform grey. #000000
        // encodes "no color" and decodes back to undefined (renderer falls back to grey).
        offset = this._writeColorRGB(view, offset, entry.color);

        offset = this._writeString(buffer, view, offset, entry.attackId || '');

        return offset;
    }

    /**
     * Write a hex color string ('#rrggbb') as 3 RGB bytes. Non-hex / missing → 0,0,0.
     */
    _writeColorRGB(view, offset, color) {
        let r = 0;
        let g = 0;
        let b = 0;
        if (typeof color === 'string' && color.charCodeAt(0) === 35 /* '#' */ && color.length >= 7) {
            const rr = parseInt(color.slice(1, 3), 16);
            const gg = parseInt(color.slice(3, 5), 16);
            const bb = parseInt(color.slice(5, 7), 16);
            if (!Number.isNaN(rr)) r = rr & 0xFF;
            if (!Number.isNaN(gg)) g = gg & 0xFF;
            if (!Number.isNaN(bb)) b = bb & 0xFF;
        }
        view.setUint8(offset, r);
        view.setUint8(offset + 1, g);
        view.setUint8(offset + 2, b);
        return offset + 3;
    }

    /**
     * Write a length-prefixed string
     */
    _writeString(buffer, view, offset, str) {
        this._textEncoder ??= new TextEncoder();
        const value = str || '';
        const target = new Uint8Array(buffer, offset + 1, Math.min(255, buffer.byteLength - offset - 1));
        if (typeof value === 'string' && this._textEncoder.encodeInto) {
            const { read, written } = this._textEncoder.encodeInto(value, target);
            if (read === value.length) {
                view.setUint8(offset, written);
                return offset + 1 + written;
            }
        }

        // encodeInto stops before a partial code point. Keep the wire's
        // exact byte prefix for long names and support older text encoders.
        const bytes = this._textEncoder.encode(value);
        const len = Math.min(bytes.length, 255);
        view.setUint8(offset, len);
        target.set(bytes.subarray(0, len));
        return offset + 1 + len;
    }

    /**
     * Debug mode: encode as JSON (for development)
     */
    _encodeAsJson(snapshot) {
        const json = JSON.stringify(snapshot);
        return new TextEncoder().encode(json).buffer;
    }
}

/**
 * Singleton instances for convenience
 */
let _encoder = null;
let _decoder = null;

export function getBinaryEncoder() {
    if (!_encoder) {
        _encoder = new BinaryEncoder();
    }
    return _encoder;
}

export function getBinaryDecoder() {
    if (!_decoder) {
        _decoder = new BinaryDecoder();
    }
    return _decoder;
}

/**
 * Utility: Compare JSON vs Binary size
 */
export function compareEncodingSizes(snapshot) {
    const jsonSize = new TextEncoder().encode(JSON.stringify(snapshot)).length;
    const encoder = getBinaryEncoder();
    const binarySize = encoder.encodeSnapshot(snapshot).byteLength;

    return {
        jsonSize,
        binarySize,
        reduction: Math.round((1 - binarySize / jsonSize) * 100),
    };
}
