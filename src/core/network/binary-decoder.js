// @ts-check

import { readMatchContinuation } from './match-continuation.js';
import { readContinuation } from './board-continuation.js';
import { COLORS, SHAPES } from '../constants.js';
import { BLIND_TICK_MS } from '../blind.js';
import {
    attackerIdHash, BINARY_MAGIC, CELL_TYPES, DELTA_FLAGS, DELTA_MAGIC, FORMAT_VERSION, GAME_PHASES,
    GARBAGE_ENTRY_FIXED_BYTES_V5, GRID_COLS, GRID_ROWS, isGarbageType, MAX_BINARY_PLAYERS, PIECE_TYPES,
} from './binary-snapshot-format.js';

/** @param {number[][]} shape a quarter turn clockwise (rotateShapeMatrix's 'right') */
const turnClockwise = (shape) => shape[0].map((_, i) => shape.map((row) => row[i]).reverse());
/**
 * Each type's shape after 0..3 clockwise turns from spawn: the wire carries a piece's
 * rotation, not its shape, so a decoded piece must be turned to match it.
 */
const TURNED_SHAPES = new Map(PIECE_TYPES.map((type) => {
    const turns = [SHAPES[type]];
    for (let i = 1; i < 4; i += 1) turns.push(turnClockwise(turns[i - 1]));
    return [type, turns];
}));

const ROW_BYTES = GRID_COLS / 2;
const MAX_NEXT_PIECES = 32;
const MAX_GARBAGE_ENTRIES = 255;
const MAX_LOCKED_PIECES = GRID_ROWS * GRID_COLS;
const MAX_ACTIVE_SHAPE_ROWS = 4;
const MAX_ACTIVE_SHAPE_COLS = 4;
const GARBAGE_ENTRY_BYTES_V3 = 7;
const GARBAGE_ENTRY_FIXED_BYTES_V4 = 24;

/** @param {unknown} value @returns {value is Record<string, any>} */
function isRecord(value) {
    return value !== null && typeof value === 'object' && !Array.isArray(value);
}

/** @param {Record<string, any>} value @param {string} field */
function hasOptionalString(value, field) {
    return value[field] === undefined || typeof value[field] === 'string';
}

/** @param {Record<string, any>} value @param {string} field */
function hasOptionalFiniteNumber(value, field) {
    return value[field] === undefined || Number.isFinite(value[field]);
}

/** @param {unknown} value @param {number} maxRows @param {number} maxCols */
function isNumberShape(value, maxRows, maxCols) {
    return Array.isArray(value)
        && value.length > 0
        && value.length <= maxRows
        && value.every((row) => Array.isArray(row)
            && row.length > 0
            && row.length <= maxCols
            && row.every(Number.isFinite));
}

/** @param {unknown} value */
function isBoardCell(value) {
    if (value === null) return true;
    if (!isRecord(value) || typeof value.type !== 'string') return false;
    const idValid = value.id === undefined
        || typeof value.id === 'string'
        || Number.isFinite(value.id);
    return hasOptionalString(value, 'shapeKey')
        && hasOptionalString(value, 'color')
        && idValid;
}

/** @param {unknown} value */
function isBoardGrid(value) {
    return Array.isArray(value)
        && value.length === GRID_ROWS
        && value.every((row) => Array.isArray(row)
            && row.length === GRID_COLS
            && row.every(isBoardCell));
}

/** @param {unknown} value */
function isActivePiece(value) {
    if (value === null) return true;
    return isRecord(value)
        && typeof value.type === 'string'
        && Number.isFinite(value.x)
        && Number.isFinite(value.y)
        && Number.isFinite(value.rotation)
        && hasOptionalString(value, 'shapeKey')
        && hasOptionalString(value, 'color')
        && (value.shape === undefined
            || isNumberShape(value.shape, MAX_ACTIVE_SHAPE_ROWS, MAX_ACTIVE_SHAPE_COLS));
}

/** @param {unknown} value */
function isGarbageEntry(value) {
    if (!isRecord(value) || typeof value.type !== 'string') return false;
    const nullableStringFields = ['attackerId', 'attackerName'];
    const numericFields = [
        'attackSeq', 'lineIndex', 'ticks', 'createdSimTick', 'sourceSimTick',
        'sourceLockSeq', 'applyAfterLockSeq', 'applySimTick',
    ];
    const attackIdValid = value.attackId === undefined
        || typeof value.attackId === 'string'
        || Number.isFinite(value.attackId);
    const holeMaskValid = value.holeMask === undefined
        || value.holeMask === null
        || (Number.isInteger(value.holeMask) && value.holeMask >= 0 && value.holeMask < (1 << GRID_COLS));
    const burstValid = value.isLastInBurst === undefined || typeof value.isLastInBurst === 'boolean';
    return nullableStringFields.every((field) => value[field] === undefined
            || value[field] === null
            || typeof value[field] === 'string')
        && ['color', 'variant', 'targetId', 'rulesHash'].every((field) => hasOptionalString(value, field))
        && numericFields.every((field) => hasOptionalFiniteNumber(value, field))
        && attackIdValid
        && holeMaskValid
        && burstValid;
}

/** @param {unknown} value */
function isLockedPiece(value) {
    if (!isRecord(value)) return false;
    const pieceIdValid = value.pieceId === undefined
        || typeof value.pieceId === 'string'
        || Number.isFinite(value.pieceId);
    return hasOptionalString(value, 'type')
        && hasOptionalString(value, 'shapeKey')
        && hasOptionalString(value, 'color')
        && isNumberShape(value.shape, GRID_ROWS, GRID_COLS)
        && Number.isFinite(value.x)
        && Number.isFinite(value.y)
        && pieceIdValid;
}

/** @param {unknown} value @returns {value is PackedPlayerSnapshotV7} */
function isPackedPlayerSnapshot(value) {
    if (!isRecord(value)) return false;
    const numericFields = [
        'score', 'lines', 'level', 'frags', 'garbagePending', 'dropCounter', 'dropInterval',
    ];
    const blindValid = value.blind === null
        || (isRecord(value.blind)
            && Number.isFinite(value.blind.clockMs)
            && Number.isFinite(value.blind.pieceTicks)
            && Array.isArray(value.blind.cells)
            && value.blind.cells.length <= GRID_ROWS * GRID_COLS
            && value.blind.cells.every((cell) => Array.isArray(cell)
                && cell.length === 2 && cell.every(Number.isFinite)));
    return typeof value.steamId === 'string'
        && typeof value.name === 'string'
        && typeof value.color === 'string'
        && numericFields.every((field) => Number.isFinite(value[field]))
        && typeof value.isAlive === 'boolean'
        && typeof value.awaitingSpawn === 'boolean'
        && isBoardGrid(value.grid)
        && isActivePiece(value.currentPiece)
        && Array.isArray(value.nextPieces)
        && value.nextPieces.length <= MAX_NEXT_PIECES
        && value.nextPieces.every((piece) => typeof piece === 'string' && PIECE_TYPES.includes(piece))
        && Array.isArray(value.garbageEntries)
        && value.garbageEntries.length <= MAX_GARBAGE_ENTRIES
        && value.garbageEntries.every(isGarbageEntry)
        && Array.isArray(value.lockedPieces)
        && value.lockedPieces.length <= MAX_LOCKED_PIECES
        && value.lockedPieces.every(isLockedPiece)
        && blindValid;
}

/** @param {PackedPlayerSnapshotV7} player @returns {PackedPlayerSnapshotV7} */
function copyPackedPlayerSnapshot(player) {
    return {
        steamId: player.steamId,
        name: player.name,
        color: player.color,
        score: player.score,
        lines: player.lines,
        level: player.level,
        frags: player.frags,
        isAlive: player.isAlive,
        awaitingSpawn: player.awaitingSpawn,
        garbagePending: player.garbagePending,
        grid: player.grid,
        currentPiece: player.currentPiece,
        nextPieces: player.nextPieces,
        dropCounter: player.dropCounter,
        dropInterval: player.dropInterval,
        garbageEntries: player.garbageEntries,
        lockedPieces: player.lockedPieces,
        blind: player.blind,
        pieceCursor: player.pieceCursor,
        piecesPlaced: player.piecesPlaced,
        crowdStamps: player.crowdStamps,
        linesUntilNextLevel: player.linesUntilNextLevel,
        seat: player.seat,
    };
}

/**
 * Binary Decoder for game state snapshots
 */
export class BinaryDecoder {
    constructor() {
        this.debugMode = typeof window !== 'undefined'
            && window.__DEBUG_JSON_SNAPSHOTS__ === true;

        // Cache for attacker ID reverse lookup
        this._attackerIdCache = new Map();
        /** @type {TextDecoder|null} */
        this._textDecoder = null;
    }

    _assertAvailable(view, offset, byteCount, label) {
        if (!Number.isInteger(offset) || offset < 0 || offset + byteCount > view.byteLength) {
            throw new RangeError(`Malformed binary snapshot: ${label} exceeds packet bounds`);
        }
    }

    _readUint8(view, offset, label) {
        this._assertAvailable(view, offset, 1, label);
        return view.getUint8(offset);
    }

    /**
     * Remember attacker ids for reverse lookup: a garbage entry carries its attacker as a
     * 32-bit hash. Ids accumulate, since a departed attacker's garbage can still be queued;
     * nothing registered them before, so peers saw `unknown_<hash>` attackers.
     * @param {Iterable<string|[string, unknown]>} ids ids, or a Map's entries
     */
    registerAttackerIds(ids) {
        for (const entry of ids) {
            const steamId = Array.isArray(entry) ? entry[0] : entry;
            if (typeof steamId === 'string' && steamId) this._attackerIdCache.set(attackerIdHash(steamId), steamId);
        }
    }

    /**
     * Decode a binary snapshot back to object form
     * @param {ArrayBuffer} buffer - Binary encoded snapshot
     * @returns {BinaryStateSnapshotV7|null} Decoded packed body
     */
    decodeSnapshot(buffer) {
        if (this.debugMode) {
            // Debug mode: decode JSON
            return this._decodeFromJson(buffer);
        }

        const view = new DataView(buffer);
        this._assertAvailable(view, 0, 12, 'snapshot header');
        let offset = 0;

        // === HEADER ===
        const magic = view.getUint32(offset, false); offset += 4;
        if (magic === DELTA_MAGIC) {
            throw new Error('Use decodeDeltaSnapshot for delta packets');
        }
        if (magic !== BINARY_MAGIC) {
            // Not binary format, try JSON fallback
            return this._decodeFromJson(buffer);
        }

        const version = view.getUint8(offset++);
        if (version !== FORMAT_VERSION) {
            throw new Error(`Binary format version mismatch: expected ${FORMAT_VERSION}, got ${version}`);
        }

        const playerCount = view.getUint8(offset++);
        if (playerCount > MAX_BINARY_PLAYERS) {
            throw new Error(`Malformed binary snapshot: player count ${playerCount} exceeds ${MAX_BINARY_PLAYERS}`);
        }
        const gamePhaseIndex = view.getUint8(offset++);
        offset++; // Reserved byte
        const tick = view.getUint32(offset, true); offset += 4;
        let simTick = tick;
        let snapshotSeq = tick;
        if (version >= 4) {
            this._assertAvailable(view, offset, 8, 'snapshot v4 header');
            simTick = view.getUint32(offset, true); offset += 4;
            snapshotSeq = view.getUint32(offset, true); offset += 4;
        }

        const gamePhase = GAME_PHASES[gamePhaseIndex] || 'waiting';

        // === PLAYER DATA ===
        const players = [];
        for (let i = 0; i < playerCount; i++) {
            const result = this._decodePlayer(buffer, view, offset, version);
            players.push(result.player);
            ({ offset } = result);
        }

        // === WINNER ===
        const hasWinner = this._readUint8(view, offset++, 'winner flag');
        let winner = null;
        if (hasWinner) {
            const winnerSteamId = this._readString(buffer, view, offset);
            ({ offset } = winnerSteamId);
            const winnerName = this._readString(buffer, view, offset);
            ({ offset } = winnerName);
            winner = { steamId: winnerSteamId.value, name: winnerName.value };
        }

        const continuation = readMatchContinuation(view, offset, this, players);
        ({ offset } = continuation);
        if (offset !== view.byteLength) {
            throw new Error(
                `Malformed binary snapshot: ${view.byteLength - offset} trailing bytes`,
            );
        }

        return {
            attackSeq: continuation.attackSeq,
            ...(continuation.hotPotatoState ? { hotPotatoState: continuation.hotPotatoState } : {}),
            players,
            gamePhase,
            winner,
            timestamp: Date.now(),
            tick,
            simTick,
            snapshotSeq,
        };
    }

    /**
     * Cheaply read the baseline tick a delta packet was encoded against, WITHOUT
     * decoding the whole delta. Lets the receiver classify a delta as current /
     * superseded-straggler / ahead-of-baseline before committing to a full decode
     * (and before throwing a noisy mismatch error). Returns null if not a delta.
     *
     * Header layout (see decodeDeltaSnapshot): magic[4] version[1] playerCount[1]
     * gamePhase[1] reserved[1] tick[4] baselineTick[4] → baselineTick at byte 12.
     */
    peekDeltaBaselineTick(buffer) {
        const view = new DataView(buffer);
        if (view.byteLength < 16) return null;
        if (view.getUint32(0, false) !== DELTA_MAGIC) return null;
        const version = view.getUint8(4);
        const baselineOffset = version >= 4 ? 20 : 12;
        if (view.byteLength < baselineOffset + 4) return null;
        return view.getUint32(baselineOffset, true);
    }

    /**
     * Decode a delta snapshot using a baseline state
     * @param {ArrayBuffer} buffer
     * @param {BinaryStateSnapshotV7} baseline
     * @returns {BinaryStateSnapshotV7|null}
     */
    decodeDeltaSnapshot(buffer, baseline) {
        if (!baseline) throw new Error('Baseline required for delta decode');

        const view = new DataView(buffer);
        this._assertAvailable(view, 0, 16, 'delta header');
        let offset = 0;

        // === HEADER ===
        const magic = view.getUint32(offset, false); offset += 4;
        if (magic !== DELTA_MAGIC) {
            // Fallback if full snapshot passed by mistake
            if (magic === BINARY_MAGIC) return this.decodeSnapshot(buffer);
            return this._decodeFromJson(buffer);
        }

        const version = view.getUint8(offset++);
        if (version !== FORMAT_VERSION) {
            throw new Error(`Binary delta format version mismatch: expected ${FORMAT_VERSION}, got ${version}`);
        }
        const playerCount = view.getUint8(offset++);
        if (playerCount > MAX_BINARY_PLAYERS) {
            throw new Error(`Malformed binary delta: player count ${playerCount} exceeds ${MAX_BINARY_PLAYERS}`);
        }
        const gamePhaseIndex = view.getUint8(offset++);
        offset++; // Reserved
        const tick = view.getUint32(offset, true); offset += 4;
        let simTick = tick;
        let snapshotSeq = tick;
        if (version >= 4) {
            this._assertAvailable(view, offset, 8, 'delta v4 header');
            simTick = view.getUint32(offset, true); offset += 4;
            snapshotSeq = view.getUint32(offset, true); offset += 4;
        }
        const baselineTick = view.getUint32(offset, true); offset += 4;

        if (baseline.tick && baseline.tick !== baselineTick) {
            throw new Error(`Delta baseline mismatch: expected ${baselineTick}, have ${baseline.tick}`);
        }

        const gamePhase = GAME_PHASES[gamePhaseIndex] || 'waiting';
        const players = [];

        // === PLAYER DELTAS ===
        // NOTE: Delta assumes player count/order matches baseline.
        // If baseline has different player count, we might crash or desync.
        // But encodeDelta guarantees structure match.
        // We must reuse baseline players for Identity fields (Name, SteamID, Color).

        for (let i = 0; i < playerCount; i++) {
            // Get baseline player
            const basePlayer = baseline.players[i];
            if (!basePlayer) {
                throw new Error(`Baseline missing player at index ${i}`);
            }

            const result = this._decodePlayerDelta(buffer, view, offset, basePlayer, version);
            players.push(result.player);
            ({ offset } = result);
        }

        // === WINNER ===
        const hasWinner = this._readUint8(view, offset++, 'delta winner flag');
        let winner = null;
        if (hasWinner) {
            const winnerSteamId = this._readString(buffer, view, offset);
            ({ offset } = winnerSteamId);
            const winnerName = this._readString(buffer, view, offset);
            ({ offset } = winnerName);
            winner = { steamId: winnerSteamId.value, name: winnerName.value };
        } else {
            // Provide baseline winner if not explicitly cleared?
            // No, encoder writes winner explicitly if present.
            // If encoder writes 0, it means no winner.
            // So we default to null.
            winner = null;
        }

        const continuation = readMatchContinuation(view, offset, this, players, baseline);
        ({ offset } = continuation);
        if (offset !== view.byteLength) {
            throw new Error(
                `Malformed binary delta: ${view.byteLength - offset} trailing bytes`,
            );
        }

        return {
            attackSeq: continuation.attackSeq,
            ...(continuation.hotPotatoState ? { hotPotatoState: continuation.hotPotatoState } : {}),
            players,
            gamePhase,
            winner,
            timestamp: Date.now(),
            tick,
            simTick,
            snapshotSeq,
        };
    }

    /**
     * @param {ArrayBuffer} buffer
     * @param {DataView} view
     * @param {number} start
     * @param {PackedPlayerSnapshotV7} basePlayer
     * @param {number} [version]
     * @returns {{player: PackedPlayerSnapshotV7, offset: number}}
     */
    _decodePlayerDelta(buffer, view, start, basePlayer, version = FORMAT_VERSION) {
        let offset = start;
        const mask = this._readUint8(view, offset++, 'player delta mask');
        const p = copyPackedPlayerSnapshot(basePlayer);

        // Stats
        if (mask & DELTA_FLAGS.STATS) {
            this._assertAvailable(view, offset, version >= 6 ? 12 : 11, 'player delta stats');
            p.score = view.getUint32(offset, true); offset += 4;
            p.lines = view.getUint16(offset, true); offset += 2;
            p.level = view.getUint8(offset++);
            p.frags = view.getUint16(offset, true); offset += 2;
            p.isAlive = view.getUint8(offset++) === 1;
            p.garbagePending = view.getUint8(offset++);
            // v6: awaitingSpawn (late joiner ≠ eliminated). Older streams leave the baseline value.
            if (version >= 6) {
                p.awaitingSpawn = view.getUint8(offset++) === 1;
            }
        }

        // Drops
        if (mask & DELTA_FLAGS.DROPS) {
            this._assertAvailable(view, offset, 4, 'player delta drops');
            p.dropCounter = view.getUint16(offset, true); offset += 2;
            p.dropInterval = view.getUint16(offset, true); offset += 2;
        }

        // Grid
        if (mask & DELTA_FLAGS.GRID) {
            const decoded = this._decodeGrid(view, offset);
            p.grid = decoded.grid;
            ({ offset } = decoded);
            // v7: paint per-garbage-row attacker colors before rebuilding locked pieces so both
            // the grid (rendered) and lockedPieces carry the attacker color.
            if (version >= 7) {
                offset = this._applyGarbageRowColors(view, offset, p.grid);
            }
        }

        // Piece
        if (mask & DELTA_FLAGS.PIECE) {
            p.currentPiece = this._decodePiece(buffer, view, offset);
            offset += 5;
        }

        // Next Pieces
        if (mask & DELTA_FLAGS.NEXT) {
            const nextPieceCount = this._readUint8(view, offset++, 'player delta next-piece count');
            if (nextPieceCount > MAX_NEXT_PIECES) {
                throw new Error(
                    `Malformed binary delta: next-piece count ${nextPieceCount} exceeds ${MAX_NEXT_PIECES}`,
                );
            }
            this._assertAvailable(view, offset, nextPieceCount, 'player delta next pieces');
            const nextPieces = [];
            for (let i = 0; i < nextPieceCount; i++) {
                const typeIndex = view.getUint8(offset++);
                if (typeIndex > 0 && typeIndex <= PIECE_TYPES.length) {
                    nextPieces.push(PIECE_TYPES[typeIndex - 1]);
                }
            }
            p.nextPieces = nextPieces;
        }

        // Garbage
        if (mask & DELTA_FLAGS.GARBAGE) {
            const garbageCount = this._readUint8(view, offset++, 'player delta garbage count');
            const garbageEntries = [];
            for (let i = 0; i < garbageCount; i++) {
                const result = this._decodeGarbageEntry(buffer, view, offset, version);
                garbageEntries.push(result.entry);
                ({ offset } = result);
            }
            p.garbageEntries = garbageEntries;
        }

        const gridChanged = Boolean(mask & DELTA_FLAGS.GRID);
        if (mask & DELTA_FLAGS.CONTINUATION) {
            offset = readContinuation(view, offset, p, gridChanged);
        }
        if (gridChanged) p.lockedPieces = this._reconstructLockedPiecesFromGrid(p.grid);

        // Hidden cells
        if (mask & DELTA_FLAGS.BLIND) {
            const result = this._decodeBlind(view, offset);
            p.blind = result.blind;
            ({ offset } = result);
        }

        return { player: p, offset };
    }

    /**
     * Decode a single player's state.
     * @param {ArrayBuffer} buffer
     * @param {DataView} view
     * @param {number} start
     * @param {number} [version]
     * @returns {{player: PackedPlayerSnapshotV7, offset: number}}
     */
    _decodePlayer(buffer, view, start, version = FORMAT_VERSION) {
        let offset = start;
        // === IDENTITY ===
        const steamId = this._readString(buffer, view, offset);
        ({ offset } = steamId);
        const name = this._readString(buffer, view, offset);
        ({ offset } = name);
        const color = this._readString(buffer, view, offset);
        ({ offset } = color);

        // === STATS ===
        this._assertAvailable(view, offset, version >= 6 ? 12 : 11, 'player stats');
        const score = view.getUint32(offset, true); offset += 4;
        const lines = view.getUint16(offset, true); offset += 2;
        const level = view.getUint8(offset++);
        const frags = view.getUint16(offset, true); offset += 2;
        const isAlive = view.getUint8(offset++) === 1;
        const garbagePending = view.getUint8(offset++);
        // v6: awaitingSpawn (late joiner ≠ eliminated). Older streams default to false.
        let awaitingSpawn = false;
        if (version >= 6) {
            awaitingSpawn = view.getUint8(offset++) === 1;
        }

        // === DROP STATE ===
        this._assertAvailable(view, offset, 4, 'player drop state');
        const dropCounter = view.getUint16(offset, true); offset += 2;
        const dropInterval = view.getUint16(offset, true); offset += 2;

        // === GRID ===
        const decoded = this._decodeGrid(view, offset);
        const { grid } = decoded;
        ({ offset } = decoded);

        // === GARBAGE ROW COLORS (v7+) ===
        if (version >= 7) {
            offset = this._applyGarbageRowColors(view, offset, grid);
        }

        // === CURRENT PIECE ===
        const currentPiece = this._decodePiece(buffer, view, offset);
        offset += 5;

        // === NEXT PIECES ===
        const nextPieceCount = this._readUint8(view, offset++, 'next-piece count');
        if (nextPieceCount > MAX_NEXT_PIECES) {
            throw new Error(`Malformed binary snapshot: next-piece count ${nextPieceCount} exceeds ${MAX_NEXT_PIECES}`);
        }
        this._assertAvailable(view, offset, nextPieceCount, 'next pieces');
        const nextPieces = [];
        for (let i = 0; i < nextPieceCount; i++) {
            const typeIndex = view.getUint8(offset++);
            if (typeIndex > 0 && typeIndex <= PIECE_TYPES.length) {
                nextPieces.push(PIECE_TYPES[typeIndex - 1]);
            }
        }

        // === GARBAGE ENTRIES ===
        const garbageCount = this._readUint8(view, offset++, 'garbage count');
        const garbageEntries = [];
        for (let i = 0; i < garbageCount; i++) {
            const result = this._decodeGarbageEntry(buffer, view, offset, version);
            garbageEntries.push(result.entry);
            ({ offset } = result);
        }

        const continuation = { grid };
        offset = readContinuation(view, offset, continuation, true);
        const lockedPieces = this._reconstructLockedPiecesFromGrid(grid);

        // === HIDDEN CELLS (v8) ===
        const blindResult = this._decodeBlind(view, offset);
        const { blind } = blindResult;
        ({ offset } = blindResult);

        return {
            player: {
                steamId: steamId.value,
                name: name.value,
                color: color.value,
                score,
                lines,
                level,
                frags,
                isAlive,
                awaitingSpawn,
                garbagePending,
                dropCounter,
                dropInterval,
                ...continuation,
                currentPiece,
                nextPieces,
                garbageEntries,
                lockedPieces,
                blind,
            },
            offset,
        };
    }

    /**
     * Decode the game grid
     */
    _decodeGrid(view, offset) {
        const start = this._readUint8(view, offset, 'first occupied row');
        if (start > GRID_ROWS) throw new Error('Malformed binary snapshot: invalid first occupied row');
        this._assertAvailable(view, offset + 1, (GRID_ROWS - start) * ROW_BYTES, 'grid');
        const grid = [];
        for (let y = 0; y < start; y++) grid.push(Array(GRID_COLS).fill(null));

        let byteIndex = 1;
        for (let y = start; y < GRID_ROWS; y++) {
            grid[y] = [];
            for (let x = 0; x < GRID_COLS; x += 2) {
                const byte = view.getUint8(offset + byteIndex);
                const cell1Type = (byte >> 4) & 0x0F;
                const cell2Type = byte & 0x0F;

                grid[y][x] = this._decodeCell(cell1Type);
                grid[y][x + 1] = this._decodeCell(cell2Type);

                byteIndex++;
            }
        }

        return { grid, offset: offset + byteIndex };
    }

    _decodeCell(cellTypeIndex) {
        if (cellTypeIndex <= 0) return null;
        const encodedType = CELL_TYPES[cellTypeIndex] || 'empty';
        let type = encodedType;
        let isGarbage = false;
        if (encodedType === 'garbage') {
            type = 'GARBAGE';
            isGarbage = true;
        } else if (encodedType === 'clean_garbage') {
            type = 'CLEAN_GARBAGE';
            isGarbage = true;
        }
        // Both garbage variants render as the SAME themed grey. The grid codec packs
        // only a 4-bit type index (no per-cell color), so we must not hand the renderer
        // a distinct literal grey for CLEAN_GARBAGE — the v4 'clean_garbage' type made it
        // decode to COLORS.CLEAN_GARBAGE (#a0a0a0), which the board's resolveColor treats
        // as a "custom" color and renders literally (skipping the theme), so clean vs
        // normal garbage showed as two mismatched greys. Pin both to the GARBAGE color so
        // resolveColor themes them uniformly. (Per-attacker garbage tint = future work,
        // carried on the garbage ENTRY, not the packed grid.)
        return {
            type,
            shapeKey: type,
            color: isGarbage ? (COLORS.GARBAGE || '#808080') : (COLORS[type] || COLORS.GARBAGE || '#808080'),
        };
    }

    _reconstructLockedPiecesFromGrid(grid) {
        if (!Array.isArray(grid)) return [];

        const pieces = [];
        for (let y = 0; y < grid.length; y += 1) {
            const row = grid[y];
            if (!Array.isArray(row)) continue;
            for (let x = 0; x < row.length; x += 1) {
                const cell = row[x];
                if (!cell) continue;
                pieces.push({
                    type: cell.type,
                    shapeKey: cell.shapeKey || cell.type,
                    shape: [[1]],
                    x,
                    y,
                    color: cell.color || COLORS[cell.type] || COLORS.GARBAGE,
                    pieceId: cell.id ?? `grid-${y}-${x}`,
                });
            }
        }
        return pieces;
    }

    /**
     * Decode a piece
     */
    _decodePiece(buffer, view, offset) {
        this._assertAvailable(view, offset, 5, 'piece');
        const typeIndex = view.getUint8(offset);
        if (typeIndex === 0) {
            return null; // No piece
        }
        if (typeIndex > PIECE_TYPES.length) {
            throw new Error(`Malformed binary snapshot: invalid piece type ${typeIndex}`);
        }

        const type = PIECE_TYPES[typeIndex - 1];
        const rotation = view.getUint8(offset + 3);
        return {
            type,
            shapeKey: type,
            // Drawn as it is turned: SHAPES alone left every rotated opponent piece
            // (and its ghost) in spawn orientation until it locked.
            shape: TURNED_SHAPES.get(type)[rotation % 4],
            color: COLORS[type],
            x: view.getUint8(offset + 1) - 128,
            y: view.getUint8(offset + 2) - 128,
            rotation,
        };
    }

    _decodeBlind(view, offset) {
        this._assertAvailable(view, offset, 4, 'hidden cells');
        const clockMs = Math.min(view.getUint16(offset, true) / 256, BLIND_TICK_MS);
        const pieceTicks = view.getUint8(offset + 2);
        const count = view.getUint8(offset + 3);
        if (count > GRID_ROWS * GRID_COLS) {
            throw new Error(`Malformed binary snapshot: hidden-cell count ${count} exceeds ${GRID_ROWS * GRID_COLS}`);
        }
        this._assertAvailable(view, offset + 4, count * 2, 'hidden cell list');
        /** @type {Array<[number, number]>} */
        const cells = [];
        for (let i = 0; i < count; i++) {
            const index = view.getUint8(offset + 4 + i * 2);
            const ticks = view.getUint8(offset + 5 + i * 2);
            if (index >= GRID_ROWS * GRID_COLS) {
                throw new Error(`Malformed binary snapshot: hidden cell ${index} is off the board`);
            }
            if (ticks > 0) cells.push([index, ticks]);
        }
        return {
            blind: { clockMs: clockMs >= BLIND_TICK_MS ? 0 : clockMs, pieceTicks, cells },
            offset: offset + 4 + count * 2,
        };
    }

    /**
     * Decode a garbage entry
     */
    _decodeGarbageEntry(buffer, view, start, version = FORMAT_VERSION) {
        let offset = start;
        let entryBytes = GARBAGE_ENTRY_BYTES_V3;
        if (version >= 5) entryBytes = GARBAGE_ENTRY_FIXED_BYTES_V5;
        else if (version >= 4) entryBytes = GARBAGE_ENTRY_FIXED_BYTES_V4;
        this._assertAvailable(view, offset, entryBytes, 'garbage entry');
        const typeByte = view.getUint8(offset++);
        const typeVal = typeByte & 0x03;
        const holeHi = (typeByte >> 2) & 0x03;
        const variant = ((typeByte >> 4) & 0x01) ? 'clean' : 'normal';
        const isLastInBurst = !!((typeByte >> 5) & 0x01);
        let type = 'other';
        if (typeVal === 0) type = 'line';
        else if (typeVal === 1) type = 'blind';
        else if (typeVal === 2) type = 'full_blind';

        const attackerHash = view.getUint32(offset, true); offset += 4;
        const holeMask = view.getUint8(offset++) | (holeHi << 8); // recombine the 10-bit mask

        const ticks = view.getUint8(offset++);

        let attackSeq = 0;
        let lineIndex = 0;
        let createdSimTick = 0;
        let sourceSimTick = 0;
        let sourceLockSeq = 0;
        let applyAfterLockSeq = 0;
        let attackIdText = '';
        let color;
        if (version >= 4) {
            attackSeq = view.getUint32(offset, true); offset += 4;
            lineIndex = view.getUint8(offset++);
            createdSimTick = view.getUint32(offset, true); offset += 4;
            sourceSimTick = view.getUint32(offset, true); offset += 4;
            sourceLockSeq = view.getUint16(offset, true); offset += 2;
            applyAfterLockSeq = view.getUint16(offset, true); offset += 2;
            if (version >= 5) {
                color = this._readColorRGB(view, offset); offset += 3;
            }
            const attackId = this._readString(buffer, view, offset);
            attackIdText = attackId.value;
            ({ offset } = attackId);
        }

        // Try to resolve attacker ID from cache
        const attackerId = this._attackerIdCache.get(attackerHash) || `unknown_${attackerHash}`;

        return {
            entry: {
                type,
                attackerId,
                holeMask,
                ticks,
                variant,
                isLastInBurst,
                attackSeq,
                attackId: attackIdText || (attackSeq ? `attack_${attackSeq}` : undefined),
                lineIndex,
                createdSimTick,
                sourceSimTick,
                sourceLockSeq,
                applyAfterLockSeq,
                color,
            },
            offset,
        };
    }

    /**
     * Read 3 RGB bytes as a hex color string. All-zero (#000000) → undefined,
     * meaning "no attacker color recorded" so the renderer falls back to grey.
     */
    _readColorRGB(view, offset) {
        const r = view.getUint8(offset);
        const g = view.getUint8(offset + 1);
        const b = view.getUint8(offset + 2);
        if (r === 0 && g === 0 && b === 0) return undefined;
        const hex = (n) => n.toString(16).padStart(2, '0');
        return `#${hex(r)}${hex(g)}${hex(b)}`;
    }

    /**
     * v7: read the per-garbage-row colors written by BinaryEncoder._encodeGarbageRowColors and
     * paint them onto the freshly decoded garbage cells (the 4-bit grid left them grey). Returns
     * the new offset. Mirrors the encoder's 1-byte-count + count*(rowIndex + 3-byte RGB) layout.
     */
    _applyGarbageRowColors(view, initialOffset, grid) {
        let offset = initialOffset;
        const count = this._readUint8(view, offset++, 'garbage-row-color count');
        for (let i = 0; i < count; i++) {
            const index = this._readUint8(view, offset++, 'garbage-row index');
            const color = this._readColorRGB(view, offset); offset += 3;
            const change = index - GRID_ROWS;
            const y = change < 0 ? index : Math.floor(change / (GRID_COLS - 1));
            const start = change < 0 ? 0 : 1 + (change % (GRID_COLS - 1));
            const row = grid?.[y];
            if (!row) continue;
            for (let x = start; x < GRID_COLS; x++) {
                const cell = row[x];
                if (cell && isGarbageType(cell.type)) cell.color = color;
            }
        }
        return offset;
    }

    /**
     * Read a length-prefixed string
     */
    _readString(buffer, view, start) {
        let offset = start;
        const len = this._readUint8(view, offset++, 'string length');
        this._assertAvailable(view, offset, len, 'string value');
        const bytes = new Uint8Array(buffer, offset, len);
        this._textDecoder ??= new TextDecoder();
        const value = this._textDecoder.decode(bytes);
        return { value, offset: offset + len };
    }

    /**
     * Fallback: decode JSON
     * @param {ArrayBuffer} buffer
     * @returns {BinaryStateSnapshotV7|null}
     */
    _decodeFromJson(buffer) {
        try {
            const text = new TextDecoder().decode(buffer);
            const parsed = JSON.parse(text);
            if (
                !isRecord(parsed)
                || !Array.isArray(parsed.players)
                || parsed.players.length > MAX_BINARY_PLAYERS
                || !parsed.players.every(isPackedPlayerSnapshot)
                || !GAME_PHASES.includes(parsed.gamePhase)
                || !Number.isFinite(parsed.timestamp)
                || !Number.isFinite(parsed.tick)
                || !Number.isFinite(parsed.simTick)
                || !Number.isFinite(parsed.snapshotSeq)
                || !(
                    parsed.winner === null
                    || (isRecord(parsed.winner)
                        && (typeof parsed.winner.steamId === 'string' || parsed.winner.steamId === null)
                        && typeof parsed.winner.name === 'string')
                )
            ) {
                throw new TypeError('JSON snapshot does not match the state contract');
            }
            return {
                players: parsed.players.map(copyPackedPlayerSnapshot),
                gamePhase: parsed.gamePhase,
                winner: parsed.winner,
                timestamp: parsed.timestamp,
                tick: parsed.tick,
                simTick: parsed.simTick,
                snapshotSeq: parsed.snapshotSeq,
            };
        } catch (e) {
            console.error('Failed to decode snapshot:', e);
            return null;
        }
    }
}
