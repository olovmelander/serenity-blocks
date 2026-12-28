// @ts-check

import { POTATO_FLAGS, readPotato, writePotato } from './potato-continuation.js';
import { readClear, writeClear } from './clear-continuation.js';

// Snapshot body v13. Both headers reserve byte 7. A quiet delta needs no
// extra bytes. There are at most eight seats and keyframes establish order.
const HEADER = 7;
const HAS_STATE = 1;
const NEW_ATTACK = 2;
const SEATS = 4;
const CLEAR = 64;
const REPORTS = 128;

/** @param {SeatContinuation|undefined} a @param {SeatContinuation|undefined} b */
function sameSeat(a, b) {
    if (!a || !b) {
        const seat = a || b;
        return !seat || !(seat.lockSeq || seat.clearSeq || seat.holder || seat.weights.length
            || seat.reported || seat.pending);
    }
    return a.lockSeq === b.lockSeq && a.clearSeq === b.clearSeq && a.holder === b.holder
        && a.reported === b.reported && a.pending === b.pending
        && a.weights.length === b.weights.length
        && a.weights.every(([id, weight], i) => b.weights[i][0] === id && b.weights[i][1] === weight);
}

// Reports carry the last accepted placement, then up to four completed
// host clears still waiting for a peer. A normal row needs ten hole bits.
/** @param {DataView} view @param {number} start @param {SeatContinuation} seat */
function writeReports(view, start, seat) {
    let offset = start;
    view.setUint32(offset, seat.reported || 0, true);
    offset += 4;
    view.setUint8(offset++, seat.pending?.length ?? 0);
    for (const clear of seat.pending || []) {
        view.setUint32(offset, clear.placement, true);
        offset += 4;
        view.setUint8(offset++, clear.depth | (clear.sendForPerfectClear ? 128 : 0));
        view.setUint8(offset++, clear.complexity);
        view.setUint8(offset++, clear.holeMasks.length);
        for (const bits of clear.holeMasks) {
            view.setUint16(offset, bits, true);
            offset += 2;
        }
    }
    return offset;
}

/** @param {DataView} view @param {number} start @param {SeatContinuation} seat */
function readReports(view, start, seat) {
    let offset = start;
    const reported = view.getUint32(offset, true);
    offset += 4;
    if (reported) seat.reported = reported;
    const count = view.getUint8(offset++);
    if (count > 4) throw new Error('Invalid pending clear count');
    let prior = reported;
    for (let i = 0; i < count; i++) {
        const placement = view.getUint32(offset, true);
        offset += 4;
        const tag = view.getUint8(offset++);
        const depth = tag & 127;
        const complexity = view.getUint8(offset++);
        const length = view.getUint8(offset++);
        if (placement <= prior || !depth || depth > 24 || complexity > 24 || length >= depth) {
            throw new Error('Invalid pending clear');
        }
        const holeMasks = [];
        for (let j = 0; j < length; j++) {
            const bits = view.getUint16(offset, true);
            if (bits > 1023) throw new Error('Invalid pending hole mask');
            holeMasks.push(bits);
            offset += 2;
        }
        seat.pending ??= [];
        seat.pending.push({
            placement, depth, complexity, holeMasks, sendForPerfectClear: !!(tag & 128),
        });
        prior = placement;
    }
    return offset;
}

/**
 * @param {DataView} view
 * @param {number} start
 * @param {import('./binary-encoding.js').BinaryEncoder} codec
 * @param {BinaryStateSnapshotV7} current
 * @param {BinaryStateSnapshotV7} [base]
 */
export function writeMatchContinuation(view, start, codec, current, base) {
    let offset = start;
    if (current.attackSeq === undefined) return offset;
    let flags = HAS_STATE;
    if (current.attackSeq !== (base?.attackSeq ?? 0)) {
        flags |= NEW_ATTACK;
        view.setUint32(offset, current.attackSeq, true);
        offset += 4;
    }
    const turn = writePotato(view, offset, current, base);
    flags |= turn.flags;
    ({ offset } = turn);
    const { players } = current;
    let changed = 0;
    for (let i = 0; i < players.length; i++) {
        if (players[i].interruptedClear || !sameSeat(players[i].seat, base?.players[i].seat)) changed |= 1 << i;
    }
    view.setUint8(HEADER, flags | (changed ? SEATS : 0));
    if (!changed) return offset;
    view.setUint8(offset++, changed);
    for (let i = 0; i < players.length; i++) {
        if (!(changed & (1 << i))) continue;
        const { seat, interruptedClear } = players[i];
        // Zero means no holder. A spent holder can still own the next KO.
        const holder = seat?.holder ? 1 + players.findIndex((p) => p.steamId === seat.holder) : 0;
        const lock = seat?.lockSeq || 0;
        const clear = seat?.clearSeq || 0;
        const reports = seat?.reported || seat?.pending?.length;
        view.setUint8(offset++, holder | (lock ? 16 : 0) | (clear ? 32 : 0)
            | (interruptedClear ? CLEAR : 0) | (reports ? REPORTS : 0));
        if (lock) { view.setUint32(offset, lock, true); offset += 4; }
        if (clear) { view.setUint32(offset, clear, true); offset += 4; }
        const maskOffset = offset++;
        let weights = 0;
        if (seat?.weights.length) {
            for (let j = 0; j < players.length; j++) {
                const entry = seat.weights.find(([id]) => id === players[j].steamId);
                if (!entry) continue;
                weights |= 1 << j;
                view.setUint8(offset++, entry[1]);
            }
        }
        view.setUint8(maskOffset, weights);
        if (reports && seat) offset = writeReports(view, offset, seat);
        if (interruptedClear) offset = writeClear(codec, view, offset, interruptedClear);
    }
    return offset;
}

/**
 * @param {DataView} view
 * @param {number} start
 * @param {import('./binary-encoding.js').BinaryDecoder} codec
 * @param {PackedPlayerSnapshotV7[]} players
 * @param {BinaryStateSnapshotV7} [base]
 */
export function readMatchContinuation(view, start, codec, players, base) {
    let offset = start;
    const flags = view.getUint8(HEADER);
    if (!flags) return { offset, attackSeq: undefined, hotPotatoState: undefined };
    if (!(flags & HAS_STATE) || (flags & ~(HAS_STATE | NEW_ATTACK | SEATS | POTATO_FLAGS))) {
        throw new Error('Invalid match continuation');
    }
    let attackSeq = base?.attackSeq ?? 0;
    if (flags & NEW_ATTACK) {
        attackSeq = view.getUint32(offset, true);
        offset += 4;
    }
    const turn = readPotato(view, offset, flags, players, base);
    const { hotPotatoState } = turn;
    ({ offset } = turn);
    if (!(flags & SEATS)) return { offset, attackSeq, hotPotatoState };
    const changed = view.getUint8(offset++);
    if (changed >> players.length) throw new Error('Invalid continuation roster');
    for (let i = 0; i < players.length; i++) {
        if (!(changed & (1 << i))) continue;
        const tag = view.getUint8(offset++);
        const holder = tag & 15;
        if (holder > players.length) throw new Error('Invalid continuation holder');
        const lockSeq = tag & 16 ? view.getUint32(offset, true) : 0;
        if (tag & 16) offset += 4;
        const clearSeq = tag & 32 ? view.getUint32(offset, true) : 0;
        if (tag & 32) offset += 4;
        const mask = view.getUint8(offset++);
        if (mask >> players.length) throw new Error('Invalid credit roster');
        /** @type {[string, number][]} */
        const weights = [];
        for (let j = 0; j < players.length; j++) {
            if (mask & (1 << j)) weights.push([players[j].steamId, view.getUint8(offset++)]);
        }
        const seat = {
            lockSeq, clearSeq, weights, holder: holder ? players[holder - 1].steamId : null,
        };
        if (tag & REPORTS) offset = readReports(view, offset, seat);
        players[i].seat = seat;
        if (tag & CLEAR) {
            const decoded = readClear(codec, view, offset);
            players[i].interruptedClear = decoded.turn;
            ({ offset } = decoded);
        }
    }
    return { offset, attackSeq, hotPotatoState };
}
