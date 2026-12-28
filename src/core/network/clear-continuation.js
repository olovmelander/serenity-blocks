// @ts-check

import { PIECE_KEYS } from '../constants.js';
import { readGroups, writeGroups } from './board-continuation.js';

// Each packet is self-contained for interrupted clears. In particular a
// settled delta must never inherit a clear from its keyframe.
const ACTIONS = [
    { type: 'move', dir: -1 }, { type: 'move', dir: 1 },
    { type: 'rotate', dir: 'left' }, { type: 'rotate', dir: 'right' }, { type: 'rotate', dir: 'flip' },
];

/**
 * @param {import('./binary-encoding.js').BinaryEncoder} codec
 * @param {DataView} view
 * @param {number} start
 * @param {InterruptedClear} turn
 */
export function writeClear(codec, view, start, turn) {
    let offset = start;
    const flags = (turn.reported ? 1 : 0) | (turn.hardDrop ? 2 : 0)
        | (turn.twist ? 4 : 0) | (turn.b2bActive ? 8 : 0);
    view.setUint8(offset++, flags | (turn.actions.length << 4));
    for (const action of turn.actions) {
        const index = ACTIONS.findIndex((a) => a.type === action.type && a.dir === action.dir);
        if (index < 0) throw new Error('Invalid buffered action');
        view.setUint8(offset++, index);
    }
    view.setUint32(offset, turn.sequence, true);
    view.setUint32(offset + 4, turn.score, true);
    view.setUint16(offset + 8, turn.lines, true);
    view.setUint16(offset + 10, turn.dropInterval, true);
    offset += 12;
    view.setUint8(offset++, turn.level);
    view.setUint8(offset++, turn.linesUntilNextLevel);
    view.setUint8(offset++, turn.firstLines);
    view.setUint8(offset++, PIECE_KEYS.indexOf(turn.sourcePiece));
    view.setUint8(offset++, turn.footprint.length);
    for (const cell of turn.footprint) view.setUint8(offset++, cell);
    offset = codec._encodeGrid(view.buffer, view, offset, turn.grid);
    offset = codec._encodeGarbageRowColors(view.buffer, view, offset, turn.grid);
    offset = writeGroups(view, offset, turn.grid, codec._getCellType);
    return codec._encodeBlind(view, offset, turn.blind);
}

/**
 * @param {import('./binary-encoding.js').BinaryDecoder} codec
 * @param {DataView} view
 * @param {number} start
 * @returns {{offset: number, turn: InterruptedClear}}
 */
export function readClear(codec, view, start) {
    let offset = start;
    const flags = view.getUint8(offset++);
    const actions = [];
    const size = flags >> 4;
    if (size > 4) throw new Error('Too many buffered actions');
    for (let i = 0; i < size; i++) {
        const action = ACTIONS[view.getUint8(offset++)];
        if (!action) throw new Error('Invalid buffered action');
        actions.push({ ...action });
    }
    const sequence = view.getUint32(offset, true);
    const score = view.getUint32(offset + 4, true);
    const lines = view.getUint16(offset + 8, true);
    const dropInterval = view.getUint16(offset + 10, true);
    offset += 12;
    const level = view.getUint8(offset++);
    const linesUntilNextLevel = view.getUint8(offset++);
    const firstLines = view.getUint8(offset++);
    const sourcePiece = PIECE_KEYS[view.getUint8(offset++)];
    const count = view.getUint8(offset++);
    if (!sourcePiece || !firstLines || firstLines > 20 || count > 4 || !level
        || !linesUntilNextLevel || linesUntilNextLevel > 15) throw new Error('Invalid interrupted clear');
    const footprint = [];
    for (let i = 0; i < count; i++) {
        const cell = view.getUint8(offset++);
        if (cell >= 240) throw new Error('Invalid lock footprint');
        footprint.push(cell);
    }
    const decoded = codec._decodeGrid(view, offset);
    const { grid } = decoded;
    let full = 0;
    for (let y = 4; y < grid.length; y++) if (grid[y].every(Boolean)) full++;
    if (full !== firstLines) throw new Error('Invalid first-wave board');
    offset = codec._applyGarbageRowColors(view, decoded.offset, grid);
    offset = readGroups(view, offset, grid);
    const { blind, offset: end } = codec._decodeBlind(view, offset);
    return {
        offset: end,
        turn: {
            reported: Boolean(flags & 1),
            hardDrop: Boolean(flags & 2),
            twist: Boolean(flags & 4),
            b2bActive: Boolean(flags & 8),
            actions,
            sequence,
            score,
            lines,
            dropInterval,
            level,
            linesUntilNextLevel,
            firstLines,
            sourcePiece,
            footprint,
            grid,
            blind,
        },
    };
}
