// @ts-check

import { readClear, writeClear } from './clear-continuation.js';

// Snapshot body v11. Both headers reserve byte 7. A quiet delta needs no
// extra bytes. There are at most eight seats and keyframes establish order.
const HEADER = 7;
const HAS_STATE = 1;
const NEW_ATTACK = 2;
const SEATS = 4;
const CLEAR = 64;

/** @param {SeatContinuation|undefined} a @param {SeatContinuation|undefined} b */
function sameSeat(a, b) {
    if (!a || !b) {
        const seat = a || b;
        return !seat || !(seat.lockSeq || seat.clearSeq || seat.holder || seat.weights.length);
    }
    return a.lockSeq === b.lockSeq && a.clearSeq === b.clearSeq && a.holder === b.holder
        && a.weights.length === b.weights.length
        && a.weights.every(([id, weight], i) => b.weights[i][0] === id && b.weights[i][1] === weight);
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
        view.setUint8(offset++, holder | (lock ? 16 : 0) | (clear ? 32 : 0) | (interruptedClear ? CLEAR : 0));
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
    if (!flags) return { offset, attackSeq: undefined };
    if (!(flags & HAS_STATE) || flags > 7) throw new Error('Invalid match continuation');
    let attackSeq = base?.attackSeq ?? 0;
    if (flags & NEW_ATTACK) {
        attackSeq = view.getUint32(offset, true);
        offset += 4;
    }
    if (!(flags & SEATS)) return { offset, attackSeq };
    const changed = view.getUint8(offset++);
    if (changed >> players.length) throw new Error('Invalid continuation roster');
    for (let i = 0; i < players.length; i++) {
        if (!(changed & (1 << i))) continue;
        const tag = view.getUint8(offset++);
        const holder = tag & 15;
        if (tag > 127 || holder > players.length) throw new Error('Invalid continuation holder');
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
        if (tag & CLEAR) {
            const decoded = readClear(codec, view, offset);
            players[i].interruptedClear = decoded.turn;
            ({ offset } = decoded);
        }
        players[i].seat = {
            lockSeq, clearSeq, weights, holder: holder ? players[holder - 1].steamId : null,
        };
    }
    return { offset, attackSeq };
}
