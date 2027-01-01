import {
    describe, expect, it, vi,
} from 'vitest';
import { BinaryDecoder, BinaryEncoder } from '../../src/core/network/binary-encoding.js';
import { consumeBinaryDelta, hydrateBinarySnapshot } from '../../src/core/network/snapshot-contract.js';

function emptyGrid() {
    return Array.from({ length: 24 }, () => Array.from({ length: 10 }, () => null));
}

function makePackedSnapshot() {
    const grid = emptyGrid();
    grid[23][0] = { type: 'I', color: '#00ffff' };
    return {
        players: [{
            steamId: '1000',
            name: 'Alpha',
            color: '#ff0000',
            score: 1,
            lines: 2,
            level: 3,
            frags: 4,
            isAlive: true,
            awaitingSpawn: false,
            garbagePending: 0,
            grid,
            currentPiece: {
                type: 'T', shape: [[1, 1, 1], [0, 1, 0]], x: 3, y: 4, rotation: 0,
            },
            nextPieces: ['I'],
            dropCounter: 0,
            dropInterval: 1000,
            garbageEntries: [{ type: 'line', holeMask: 1, clearSummary: { lines: [1] } }],
            lockedPieces: [{
                type: 'O', shape: [[1, 1], [1, 1]], x: 4, y: 20,
            }],
            blind: { clockMs: 40, pieceTicks: 30, cells: [[230, 12]] },
        }],
        gamePhase: 'playing',
        winner: null,
        timestamp: 100,
        tick: 10,
        simTick: 20,
        snapshotSeq: 3,
    };
}

describe('binary snapshot hydration contract', () => {
    it.each([true, false])('hands off fresh delta data and protects the keyframe (new queue %s)', (replace) => {
        const encoder = new BinaryEncoder();
        const decoder = new BinaryDecoder();
        const start = makePackedSnapshot();
        start.attackSeq = 1;
        const [initial] = start.players;
        const grid = emptyGrid();
        grid[23] = Array.from({ length: 10 }, (_, x) => ({ type: x < 4 ? 'I' : 'J' }));
        initial.interruptedClear = {
            grid,
            blind: structuredClone(initial.blind),
            actions: [{ type: 'move', dir: -1 }],
            footprint: [230, 231, 232, 233],
            sourcePiece: 'I',
            sequence: 9,
            score: 200,
            level: 3,
            linesUntilNextLevel: 12,
            firstLines: 1,
        };
        const key = decoder.decodeSnapshot(encoder.encodeSnapshot(start));
        const saved = structuredClone(key);
        const next = structuredClone(start);
        const [current] = next.players;
        if (replace) {
            current.garbageEntries[0].holeMask = 513;
            current.nextPieces[0] = 'Z';
        }
        const packet = encoder.encodeDeltaSnapshot(next, start);
        const delta = decoder.decodeDeltaSnapshot(packet, key);
        const [raw] = delta.players;
        const [live] = consumeBinaryDelta(delta, key).players;
        expect(raw.grid).toBe(key.players[0].grid);
        expect(live.grid).not.toBe(raw.grid);
        expect(raw.interruptedClear).toBeDefined();
        expect(raw.interruptedClear).not.toBe(key.players[0].interruptedClear);
        expect(live.interruptedClear).toBe(raw.interruptedClear);
        expect(live.garbageEntries === raw.garbageEntries).toBe(replace);
        expect(live.nextPieces === raw.nextPieces).toBe(replace);
        const original = structuredClone(live);
        live.garbageEntries[0].holeMask = 0;
        live.nextPieces.pop();
        live.interruptedClear.grid[23][0].id = 'overwritten';
        live.interruptedClear.footprint.length = 0;
        live.interruptedClear.actions[0].dir = 1;
        live.interruptedClear.blind.cells[0][1] = 0;
        expect(key).toEqual(saved);
        const later = decoder.decodeDeltaSnapshot(packet, key);
        expect(consumeBinaryDelta(later, key).players[0]).toEqual(original);
        delete current.interruptedClear;
        const finished = decoder.decodeDeltaSnapshot(encoder.encodeDeltaSnapshot(next, start), key);
        expect(consumeBinaryDelta(finished, key).players[0].interruptedClear).toBeUndefined();
    });

    it('gives empty queues independent storage without invoking the deep cloner', () => {
        const packed = makePackedSnapshot();
        packed.players[0].garbageEntries = [];
        const clone = vi.spyOn(globalThis, 'structuredClone');
        try {
            const first = hydrateBinarySnapshot(packed);
            const next = hydrateBinarySnapshot(packed);
            expect(clone).not.toHaveBeenCalledWith(packed.players[0].garbageEntries);
            first.players[0].garbageEntries.push({ type: 'line', holeMask: 8 });
            expect(next.players[0].garbageEntries).toEqual([]);
            expect(packed.players[0].garbageEntries).toEqual([]);
        } finally {
            clone.mockRestore();
        }
    });

    it('isolates an interrupted clear without serializing its extra board on each update', () => {
        const packed = makePackedSnapshot();
        const [player] = packed.players;
        const turn = {
            grid: emptyGrid(),
            blind: { pieceTicks: 1, clockMs: 42, cells: [[231, 5]] },
            actions: [{ type: 'move', dir: -1 }, { type: 'rotate', dir: 'right' }],
            footprint: [211, 221, 231, 232],
            sourcePiece: 'L',
            sequence: 10,
            score: 200,
            firstLines: 1,
        };
        turn.grid[23][1] = { type: 'L', color: '#ff8811', id: 8 };
        player.interruptedClear = turn;
        const expected = structuredClone(turn);
        const clone = vi.spyOn(globalThis, 'structuredClone');
        try {
            const first = hydrateBinarySnapshot(packed).players[0].interruptedClear;
            expect(first).toEqual(expected);
            first.grid[23][1].id = 90;
            first.grid[23][1] = null;
            first.actions[0].dir = 1;
            first.actions.pop();
            first.footprint.pop();
            first.blind.cells[0][1] = 0;
            first.blind.pieceTicks = 0;
            expect(turn).toEqual(expected);
            expect(hydrateBinarySnapshot(packed).players[0].interruptedClear).toEqual(expected);
            expect(clone).not.toHaveBeenCalledWith(turn);
            expect(clone).not.toHaveBeenCalledWith(turn.grid);
        } finally {
            clone.mockRestore();
        }
    });

    it('hydrates wrapper metadata without contaminating the raw delta baseline', () => {
        const packed = makePackedSnapshot();
        const hydrated = hydrateBinarySnapshot(packed, {
            roundGeneration: 5,
            migrationEpoch: 2,
            digest: 'abc',
            acknowledgements: { 1000: 9 },
        });

        expect(hydrated).not.toBe(packed);
        expect(hydrated.players[0]).not.toBe(packed.players[0]);
        expect(hydrated).toMatchObject({
            roundGeneration: 5,
            migrationEpoch: 2,
            digest: 'abc',
        });
        expect(hydrated.players[0]).toMatchObject({ lastInputSeq: 9 });
        expect(hydrated.players[0]).toHaveProperty('lastAttackerId', undefined);
        expect(hydrated.players[0]).toHaveProperty('lockSeq', undefined);
        expect(hydrated).toHaveProperty('hotPotatoState', undefined);

        expect(packed).not.toHaveProperty('roundGeneration');
        expect(packed.players[0]).not.toHaveProperty('lastInputSeq');
    });

    it('deeply isolates live mutable state from the retained packed baseline', () => {
        const packed = makePackedSnapshot();
        const hydrated = hydrateBinarySnapshot(packed);

        hydrated.players[0].grid[23][0].color = '#ffffff';
        hydrated.players[0].currentPiece.shape[0][0] = 0;
        hydrated.players[0].nextPieces.push('O');
        hydrated.players[0].garbageEntries[0].holeMask = 2;
        hydrated.players[0].garbageEntries[0].clearSummary.lines.push(2);
        hydrated.players[0].lockedPieces[0].shape[0][0] = 0;
        hydrated.players[0].blind.pieceTicks = 99;
        hydrated.players[0].blind.cells[0][1] = 99;

        expect(packed.players[0].grid[23][0].color).toBe('#00ffff');
        expect(packed.players[0].currentPiece.shape[0][0]).toBe(1);
        expect(packed.players[0].nextPieces).toEqual(['I']);
        expect(packed.players[0].garbageEntries[0]).toMatchObject({
            holeMask: 1,
            clearSummary: { lines: [1] },
        });
        expect(packed.players[0].lockedPieces[0].shape[0][0]).toBe(1);
        expect(packed.players[0].blind).toEqual({ clockMs: 40, pieceTicks: 30, cells: [[230, 12]] });
    });

    it('isolates turn order and pending hole masks from a retained keyframe', () => {
        const packed = makePackedSnapshot();
        packed.hotPotatoState = { enabled: true, order: ['1000'], targets: { 1000: 3 } };
        packed.players[0].seat = { weights: [], pending: [{ placement: 7, holeMasks: [3] }] };
        const before = structuredClone(packed);
        const first = hydrateBinarySnapshot(packed);
        first.players[0].seat.pending[0].holeMasks.pop();
        expect(packed.players[0].seat).toEqual(before.players[0].seat);
        first.hotPotatoState.order.pop();
        first.hotPotatoState.targets['1000'] = 4;
        expect(packed).toEqual(before);
    });

    it('keeps a retained baseline intact for a later hydrate after the prior payload is mutated (P0-8)', () => {
        // steam-networking retains the packed snapshot as the delta baseline; a later delta is
        // reconstructed from it and re-hydrated. A consumer mutating an earlier hydrated payload
        // must not corrupt that reused baseline.
        const packed = makePackedSnapshot();

        const first = hydrateBinarySnapshot(packed, { acknowledgements: { 1000: 1 } });
        first.players[0].grid[23][0].color = '#ffffff';
        first.players[0].grid[23][0] = null;
        first.players[0].lockedPieces[0].y = 999;
        first.players[0].currentPiece.x = -100;

        const second = hydrateBinarySnapshot(packed, { acknowledgements: { 1000: 2 } });
        expect(second.players[0].grid[23][0]).toEqual({ type: 'I', color: '#00ffff' });
        expect(second.players[0].lockedPieces[0].y).toBe(20);
        expect(second.players[0].currentPiece.x).toBe(3);
        expect(second.players[0].lastInputSeq).toBe(2);
    });
});
