// @ts-check

// Two match-header bits. Reuse an unchanged turn directly from the
// keyframe. While the potato is between holders only the timer moves.
const TURN = 8;
const BASE = 16;
export const POTATO_FLAGS = TURN | BASE;

/** @param {HotPotatoStateSnapshot} state @param {HotPotatoStateSnapshot|null|undefined} base */
function sameTurn(state, base) {
    return base?.enabled && Array.isArray(base.order) && base.targets && state.generation === base.generation
        && state.holder === base.holder && state.lastHolder === base.lastHolder
        && state.sent === base.sent && state.target === base.target
        && state.order.length === base.order.length
        && state.order.every((id, i) => base.order[i] === id)
        && Object.keys(state.targets).length === Object.keys(base.targets).length
        && Object.keys(state.targets).every((id) => state.targets[id] === base.targets[id]);
}

/**
 * @param {DataView} view @param {number} start
 * @param {BinaryStateSnapshotV7} current @param {BinaryStateSnapshotV7} [base]
 */
export function writePotato(view, start, current, base) {
    const { hotPotatoState: state, players } = current;
    let offset = start;
    if (!state?.enabled || !Array.isArray(state.order) || !state.targets) return { offset, flags: 0 };
    if (sameTurn(state, base?.hotPotatoState)) {
        if (state.waitMs === base?.hotPotatoState?.waitMs) return { offset, flags: BASE };
        view.setUint16(offset, state.waitMs, true);
        return { offset: offset + 2, flags: BASE | TURN };
    }
    // One-based roster indices. Zero denotes a seat no longer present.
    /** @param {string|null} id */
    const index = (id) => 1 + players.findIndex((player) => player.steamId === id);
    view.setUint32(offset, state.generation, true);
    view.setUint16(offset + 4, state.waitMs, true);
    view.setUint16(offset + 6, state.sent, true);
    view.setUint16(offset + 8, state.target, true);
    offset += 10;
    view.setUint8(offset++, index(state.holder) | (index(state.lastHolder) << 4));
    const order = state.order.map(index).filter(Boolean);
    view.setUint8(offset++, order.length);
    for (const id of order) view.setUint8(offset++, id);
    const maskOffset = offset++;
    let mask = 0;
    for (let i = 0; i < players.length; i++) {
        const target = state.targets[players[i].steamId];
        if (!target) continue;
        mask |= 1 << i;
        view.setUint16(offset, target, true);
        offset += 2;
    }
    view.setUint8(maskOffset, mask);
    return { offset, flags: TURN };
}

/**
 * @param {DataView} view @param {number} start @param {number} flags
 * @param {PackedPlayerSnapshotV7[]} players @param {BinaryStateSnapshotV7} [base]
 * @returns {{offset: number, hotPotatoState?: HotPotatoStateSnapshot}}
 */
export function readPotato(view, start, flags, players, base) {
    let offset = start;
    if (flags & BASE) {
        const state = base?.hotPotatoState;
        if (!state?.enabled) throw new Error('Missing potato baseline');
        if (!(flags & TURN)) return { offset, hotPotatoState: state };
        const waitMs = view.getUint16(offset, true);
        return { offset: offset + 2, hotPotatoState: { ...state, waitMs } };
    }
    if (!(flags & TURN)) return { offset };
    const generation = view.getUint32(offset, true);
    const waitMs = view.getUint16(offset + 4, true);
    const sent = view.getUint16(offset + 6, true);
    const target = view.getUint16(offset + 8, true);
    offset += 10;
    const holders = view.getUint8(offset++);
    const count = view.getUint8(offset++);
    const size = players.length;
    if ((holders & 15) > size || (holders >> 4) > size || count > size) throw new Error('Invalid potato roster');
    const order = [];
    let seen = 0;
    for (let i = 0; i < count; i++) {
        const id = view.getUint8(offset++);
        if (!id || id > size || (seen & (1 << id))) throw new Error('Invalid potato order');
        order.push(players[id - 1].steamId);
        seen |= 1 << id;
    }
    const mask = view.getUint8(offset++);
    if (mask >> size) throw new Error('Invalid potato targets');
    /** @type {Record<string, number>} */
    const targets = {};
    for (let i = 0; i < size; i++) {
        if (!(mask & (1 << i))) continue;
        targets[players[i].steamId] = view.getUint16(offset, true);
        offset += 2;
    }
    const holder = players[(holders & 15) - 1]?.steamId ?? null;
    const lastHolder = players[(holders >> 4) - 1]?.steamId ?? null;
    return {
        offset,
        hotPotatoState: {
            enabled: true, holder, sent, target, targets, order, lastHolder, waitMs, generation,
        },
    };
}
