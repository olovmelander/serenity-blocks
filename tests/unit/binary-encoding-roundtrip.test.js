/**
 * @fileoverview Round-trip tests for the 4-bit-per-cell binary snapshot protocol.
 *
 * The binary codec (binary-encoding.js) is the wire format for host-authoritative
 * multiplayer state, yet was almost entirely untested. These tests assert that a
 * representative snapshot survives encode -> decode (full and delta) with its
 * scalar stats, identity, grid occupancy, and game phase intact, and that the
 * binary form is materially smaller than JSON (remediation Phase 3).
 */

import {
    describe, expect, it, vi,
} from 'vitest';
import {
    BinaryDecoder,
    BinaryEncoder,
    getBinaryEncoder,
    getBinaryDecoder,
    compareEncodingSizes,
} from '../../src/core/network/binary-encoding.js';

const GRID_ROWS = 24;
const GRID_COLS = 10;

function emptyGrid() {
    return Array.from({ length: GRID_ROWS }, () => Array.from({ length: GRID_COLS }, () => null));
}

function makePlayer(overrides = {}) {
    return {
        steamId: '1000',
        name: 'Alpha',
        color: '#ff0000',
        score: 12345,
        lines: 42,
        level: 5,
        frags: 3,
        isAlive: true,
        awaitingSpawn: false,
        garbagePending: 2,
        dropCounter: 100,
        dropInterval: 800,
        grid: emptyGrid(),
        currentPiece: null,
        nextPieces: ['I', 'O', 'T'],
        garbageEntries: [],
        lockedPieces: [],
        blind: null,
        lastInputSeq: 7,
        ...overrides,
    };
}

function makeSnapshot(players) {
    return {
        players,
        gamePhase: 'playing',
        winner: null,
        timestamp: 0,
        tick: 99,
        simTick: 1234,
        snapshotSeq: 56,
    };
}

function appendTrailingByte(buffer, value = 0xa5) {
    const bytes = new Uint8Array(buffer);
    const tailed = new Uint8Array(bytes.byteLength + 1);
    tailed.set(bytes);
    tailed[bytes.byteLength] = value;
    return tailed.buffer;
}

describe('garbage queue deltas', () => {
    const row = {
        type: 'line',
        attackerId: '1000',
        attackSeq: 37,
        attackId: 'r1-a37',
        lineIndex: 1,
        holeMask: 512,
        variant: 'normal',
        isLastInBurst: true,
        ticks: 0,
        color: '#ff1744',
        createdSimTick: 150,
        sourceSimTick: 140,
        sourceLockSeq: 9,
        applyAfterLockSeq: 11,
    };

    function snapshot(last) {
        return makeSnapshot([makePlayer({
            garbageEntries: [{ ...row, lineIndex: 0, isLastInBurst: false }, last],
        })]);
    }

    it('compares the packed fields without serializing unchanged queues or their local metadata', () => {
        const encoder = new BinaryEncoder();
        const base = snapshot({ ...row, clearSummary: { depth: 2 } });
        const next = snapshot({ ...row, clearSummary: { depth: 2 } });
        const stringify = vi.spyOn(JSON, 'stringify');
        const write = vi.spyOn(encoder, '_encodeGarbageEntry');
        let calls;
        try {
            encoder.encodeDeltaSnapshot(next, base);
            calls = stringify.mock.calls.length;
        } finally {
            stringify.mockRestore();
        }
        expect(write).not.toHaveBeenCalled();
        expect(calls).toBe(0);
    });

    it.each([
        ['type', 'blind'], ['attackerId', '2000'], ['attackSeq', 38], ['attackId', 'r2-a37'],
        ['lineIndex', 2], ['holeMask', 256], ['variant', 'clean'], ['isLastInBurst', false],
        ['ticks', 4], ['color', '#00e676'], ['createdSimTick', 151], ['sourceSimTick', 141],
        ['sourceLockSeq', 10], ['applyAfterLockSeq', 12],
    ])('transmits a change to only %s in the second row', (field, value) => {
        const encoder = new BinaryEncoder();
        const decoder = new BinaryDecoder();
        const base = snapshot(row);
        const next = snapshot({ ...row, [field]: value });
        const before = decoder.decodeSnapshot(encoder.encodeSnapshot(base));
        const full = decoder.decodeSnapshot(encoder.encodeSnapshot(next));
        const delta = decoder.decodeDeltaSnapshot(encoder.encodeDeltaSnapshot(next, base), before);
        expect(full.players[0].garbageEntries).not.toEqual(before.players[0].garbageEntries);
        expect(delta.players[0].garbageEntries).toEqual(full.players[0].garbageEntries);
    });
});

describe('snapshot packet ownership', () => {
    it('reuses one scratch buffer across full and delta packets without exposing its contents', () => {
        const encoder = new BinaryEncoder();
        const full = vi.spyOn(encoder, '_encodePlayer');
        const delta = vi.spyOn(encoder, '_encodePlayerDelta');
        const base = makeSnapshot([makePlayer({ name: '長い名前'.repeat(10), pieceCursor: 5 })]);
        const later = makeSnapshot([makePlayer({ name: 'B', pieceCursor: 6, score: 9 })]);
        const first = encoder.encodeSnapshot(base);
        const scratch = full.mock.calls[0][0];
        new Uint8Array(scratch).fill(0xff);
        const change = encoder.encodeDeltaSnapshot(later, base);
        const next = encoder.encodeSnapshot(later);
        const reference = () => new BinaryEncoder();
        expect(first).toEqual(reference().encodeSnapshot(base));
        expect(change).toEqual(reference().encodeDeltaSnapshot(later, base));
        expect(next).toEqual(reference().encodeSnapshot(later));
        expect(delta.mock.calls[0][0]).toBe(scratch);
        expect(full.mock.calls[1][0]).toBe(scratch);
        expect(next).not.toBe(scratch);
    });

    it('keeps nested writes, failed writes and roster changes independent', () => {
        const encoder = new BinaryEncoder();
        const snapshot = makeSnapshot([makePlayer()]);
        const other = { ...makeSnapshot([makePlayer({ name: 'Nested' })]), tick: 5 };
        const expected = encoder.encodeSnapshot(snapshot);
        let nested;
        Object.defineProperty(snapshot.players[0], 'name', {
            get() {
                nested = encoder.encodeSnapshot(other);
                return 'Alpha';
            },
        });
        expect(encoder.encodeSnapshot(snapshot)).toEqual(expected);
        expect(nested).toEqual(new BinaryEncoder().encodeSnapshot(other));
        const broken = makePlayer();
        Object.defineProperty(broken, 'grid', { get() { throw new Error('incomplete board'); } });
        expect(() => encoder.encodeSnapshot(makeSnapshot([broken]))).toThrow('incomplete board');
        const two = makeSnapshot([makePlayer(), makePlayer({ steamId: '2000' })]);
        expect(encoder.encodeSnapshot(two)).toEqual(new BinaryEncoder().encodeSnapshot(two));
        expect(encoder.encodeSnapshot(snapshot)).toEqual(expected);
    });
});

describe('snapshot UTF-8 fields', () => {
    it('writes short strings in place and decodes each as an independent message', () => {
        const encoder = new BinaryEncoder();
        const decoder = new BinaryDecoder();
        const players = [makePlayer({ name: 'Åsa 🌙' }), makePlayer({ steamId: '2000', name: '\uFEFF李' })];
        const encode = vi.spyOn(TextEncoder.prototype, 'encode');
        const decode = vi.spyOn(TextDecoder.prototype, 'decode');
        try {
            const packet = encoder.encodeSnapshot(makeSnapshot(players));
            const restored = decoder.decodeSnapshot(packet);
            expect(restored.players.map((p) => p.name)).toEqual(['Åsa 🌙', '李']);
            expect(encode).not.toHaveBeenCalled();
            expect(new Set(decode.mock.contexts).size).toBe(1);
        } finally {
            encode.mockRestore();
            decode.mockRestore();
        }
    });

    it('keeps the same packet when the runtime lacks encodeInto', () => {
        const state = makeSnapshot([makePlayer({ name: 'Älva 🌙' })]);
        const expected = new BinaryEncoder().encodeSnapshot(state);
        const encoder = new BinaryEncoder();
        const legacy = new TextEncoder();
        encoder._textEncoder = { encode: legacy.encode.bind(legacy) };
        expect(encoder.encodeSnapshot(state)).toEqual(expected);
    });

    it.each(['', 'ø'.repeat(127), `${'a'.repeat(254)}🌙`, '語'.repeat(85), '\uD800', 'b'.repeat(300)])(
        'preserves the original 255-byte prefix even at a partial code point (%#)',
        (value) => {
            const buffer = new ArrayBuffer(300);
            const view = new DataView(buffer);
            const encoder = new BinaryEncoder();
            const expected = new TextEncoder().encode(value).slice(0, 255);
            const next = encoder._writeString(buffer, view, 12, value);
            expect(next).toBe(13 + expected.length);
            expect(view.getUint8(12)).toBe(expected.length);
            expect(new Uint8Array(buffer, 13, expected.length)).toEqual(expected);
            expect(encoder._writeString(buffer, view, next, 'OK')).toBe(next + 3);
            const decoder = new BinaryDecoder();
            expect(decoder._readString(buffer, view, 12).value).toBe(new TextDecoder().decode(expected));
            expect(decoder._readString(buffer, view, next).value).toBe('OK');
        },
    );
});

describe('host migration data', () => {
    const encoder = getBinaryEncoder();
    const decoder = getBinaryDecoder();
    const stream = { pieceCursor: 0, piecesPlaced: 70001, crowdStamps: 9 };
    const encode = (player) => encoder.encodeSnapshot(makeSnapshot([player]));
    const cells = (id) => ({ type: 'T', id });

    it('keeps a clear independent of its display frame and retires it on a settled delta', () => {
        const grid = emptyGrid();
        grid[23] = Array.from({ length: 10 }, (_, x) => cells(x >> 1));
        const turn = {
            grid,
            score: 125,
            lines: 1,
            level: 1,
            linesUntilNextLevel: 14,
            dropInterval: 750,
            firstLines: 1,
            sourcePiece: 'T',
            sequence: 49,
            footprint: [236, 237, 238, 239],
            blind: { clockMs: 1.5, pieceTicks: 1, cells: [[231, 10]] },
            twist: true,
            b2bActive: false,
            actions: [
                { type: 'rotate', dir: 'flip' }, { type: 'rotate', dir: 'right' },
                { type: 'move', dir: -1 }, { type: 'rotate', dir: 'left' },
            ],
            hardDrop: true,
            reported: false,
        };
        const before = makeSnapshot([makePlayer(stream)]);
        before.attackSeq = 0;
        const during = structuredClone(before);
        during.players[0].interruptedClear = turn;
        const full = encoder.encodeSnapshot(during);
        const packed = decoder.decodeSnapshot(full);
        const inFlight = decoder.decodeDeltaSnapshot(
            encoder.encodeDeltaSnapshot(during, before),
            decoder.decodeSnapshot(encoder.encodeSnapshot(before)),
        );
        for (const frame of [packed, inFlight]) {
            const player = frame.players[0];
            expect(player.grid[23].every((c) => c === null)).toBe(true);
            expect(player.interruptedClear).toMatchObject({ ...turn, grid: expect.any(Array) });
            const row = player.interruptedClear.grid[23];
            expect(row[0].id).toBe(row[1].id);
            expect(row[0].id).not.toBe(row[2].id);
        }
        const settled = decoder.decodeDeltaSnapshot(encoder.encodeDeltaSnapshot(before, during), packed);
        expect(settled.players[0].interruptedClear).toBeUndefined();
        expect(packed.players[0].interruptedClear.reported).toBe(false);
        const start = encoder.encodeSnapshot(before).byteLength + 3;
        for (let n = start; n < full.byteLength; n++) expect(() => decoder.decodeSnapshot(full.slice(0, n))).toThrow();
        const bytes = new Uint8Array(full);
        bytes[start] = 0x50;
        expect(() => decoder.decodeSnapshot(full)).toThrow(/Too many buffered actions/);
        bytes[start] = 0x10;
        bytes[start + 1] = 9;
        expect(() => decoder.decodeSnapshot(full)).toThrow(/Invalid buffered action/);
    });

    it('carries credit, counters and the level clock with sparse independent deltas', () => {
        const base = makeSnapshot(Array.from({ length: 8 }, (_, i) => makePlayer({
            ...stream, steamId: String(i), linesUntilNextLevel: 15,
        })));
        base.attackSeq = 65537;
        const seat = {
            lockSeq: 65538,
            clearSeq: 15,
            holder: '7',
            weights: [['0', 2], ['7', 255]],
        };
        base.players[3].seat = seat;
        const packed = decoder.decodeSnapshot(encoder.encodeSnapshot(base));
        expect(packed.players[3].seat).toEqual(seat);
        const quiet = encoder.encodeDeltaSnapshot(base, base);
        const unchanged = decoder.decodeDeltaSnapshot(quiet, packed);
        expect(unchanged.players[3].seat).toEqual(seat);
        expect(unchanged.attackSeq).toBe(65537);
        const next = structuredClone(base);
        next.attackSeq++;
        next.players[3].seat.weights = [];
        next.players[7].linesUntilNextLevel = 1;
        const delta = encoder.encodeDeltaSnapshot(next, base);
        const after = decoder.decodeDeltaSnapshot(delta, packed);
        expect(after.attackSeq).toBe(65538);
        expect(after.players[3].seat).toEqual(next.players[3].seat);
        expect(after.players[7].linesUntilNextLevel).toBe(1);
        expect(packed.players[3].seat).toEqual(seat);
        expect(packed.players[7].linesUntilNextLevel).toBe(15);
        const reset = structuredClone(base);
        delete reset.players[3].seat;
        reset.attackSeq = 0;
        const cleared = decoder.decodeDeltaSnapshot(encoder.encodeDeltaSnapshot(reset, base), packed);
        expect(cleared.players[3].seat).toEqual({
            lockSeq: 0, clearSeq: 0, holder: null, weights: [],
        });
        expect(cleared.attackSeq).toBe(0);
    });

    it('encodes an eight-seat Hot Potato turn once and sends a two-byte clock delta', () => {
        const before = makeSnapshot(Array.from({ length: 8 }, (_, n) => makePlayer({
            ...stream, steamId: String(n),
        })));
        before.attackSeq = 0;
        const quiet = encoder.encodeDeltaSnapshot(before, before).byteLength;
        const during = structuredClone(before);
        during.hotPotatoState = {
            enabled: true,
            generation: 70001,
            holder: null,
            lastHolder: '7',
            target: 0,
            sent: 0,
            waitMs: 2000,
            order: ['4', '7', '2', '1', '3', '5', '0', '6'],
            targets: { 0: 3, 7: 257 },
        };
        const full = encoder.encodeSnapshot(during);
        const packed = decoder.decodeSnapshot(full);
        expect(packed.hotPotatoState).toEqual(during.hotPotatoState);
        expect(encoder.encodeDeltaSnapshot(during, during).byteLength).toBe(quiet);
        const later = structuredClone(during);
        later.hotPotatoState.waitMs = 5;
        const clock = encoder.encodeDeltaSnapshot(later, during);
        expect(clock.byteLength).toBe(quiet + 2);
        expect(decoder.decodeDeltaSnapshot(clock, packed).hotPotatoState).toEqual(later.hotPotatoState);
        expect(packed.hotPotatoState.waitMs).toBe(2000);
        const next = structuredClone(during);
        Object.assign(next.hotPotatoState, {
            holder: '0', waitMs: 0, target: 3, sent: 1, generation: 70003, order: ['4'],
        });
        const delta = encoder.encodeDeltaSnapshot(next, during);
        expect(decoder.decodeDeltaSnapshot(delta, packed).hotPotatoState).toEqual(next.hotPotatoState);
        expect(decoder.decodeDeltaSnapshot(encoder.encodeDeltaSnapshot(before, during), packed).hotPotatoState)
            .toBeUndefined();
        for (let i = 1; i <= 25; i++) expect(() => decoder.decodeSnapshot(full.slice(0, -i))).toThrow();
        const bytes = new Uint8Array(full);
        bytes[bytes.length - 6] = 5; // a second occurrence of the first participant
        expect(() => decoder.decodeSnapshot(full)).toThrow(/potato order/);
        bytes[bytes.length - 15] = 9;
        expect(() => decoder.decodeSnapshot(full)).toThrow(/potato roster/);
        bytes[7] = 17;
        expect(() => decoder.decodeSnapshot(full)).toThrow(/potato baseline/);
    });

    it('retires pending clears independently of the acknowledged placement on a delta', () => {
        const seat = {
            lockSeq: 15,
            clearSeq: 4,
            weights: [],
            holder: null,
            reported: 69980,
            pending: [{
                placement: 70000, depth: 3, complexity: 2, sendForPerfectClear: true, holeMasks: [512, 3],
            }],
        };
        const before = makeSnapshot([makePlayer({ ...stream, seat })]);
        before.attackSeq = 12;
        const full = encoder.encodeSnapshot(before);
        const packed = decoder.decodeSnapshot(full);
        expect(packed.players[0].seat).toEqual(seat);
        const after = structuredClone(before);
        delete after.players[0].seat.pending;
        after.players[0].seat.reported = 70000;
        const delta = encoder.encodeDeltaSnapshot(after, before);
        const settled = decoder.decodeDeltaSnapshot(delta, packed);
        expect(settled.players[0].seat).toEqual(after.players[0].seat);
        const quiet = encoder.encodeDeltaSnapshot(after, after);
        expect(decoder.decodeDeltaSnapshot(quiet, settled).players[0].seat.reported).toBe(70000);
        expect(packed.players[0].seat).toEqual(seat);
        const bytes = new Uint8Array(full);
        for (let i = 1; i <= 16; i++) expect(() => decoder.decodeSnapshot(full.slice(0, -i))).toThrow();
        bytes[bytes.length - 1] = 4;
        expect(() => decoder.decodeSnapshot(full)).toThrow(/pending hole mask/);
        bytes[bytes.length - 5] = 3;
        expect(() => decoder.decodeSnapshot(full)).toThrow(/pending clear/);
        bytes[bytes.length - 12] = 5;
        expect(() => decoder.decodeSnapshot(full)).toThrow(/pending clear count/);
    });

    it('rejects truncation and references outside the announced roster', () => {
        const snapshot = makeSnapshot([makePlayer({
            ...stream,
            seat: {
                lockSeq: 0, clearSeq: 0, holder: '1000', weights: [['1000', 1]],
            },
        })]);
        snapshot.attackSeq = 1;
        const full = encoder.encodeSnapshot(snapshot);
        const bytes = new Uint8Array(full);
        for (let n = 1; n <= 8; n++) expect(() => decoder.decodeSnapshot(full.slice(0, -n))).toThrow();
        bytes[bytes.length - 2] = 2;
        expect(() => decoder.decodeSnapshot(full)).toThrow(/credit roster/);
        bytes[bytes.length - 3] = 2;
        expect(() => decoder.decodeSnapshot(full)).toThrow(/continuation holder/);
        bytes[bytes.length - 4] = 2;
        expect(() => decoder.decodeSnapshot(full)).toThrow(/continuation roster/);
    });

    it('keeps neighbouring and split identities across keyframes and identity-only deltas', () => {
        const base = makeSnapshot([makePlayer(stream)]);
        const { grid } = base.players[0];
        grid[20][2] = cells(1);
        grid[20][3] = cells(2);
        grid[21][2] = cells(1);
        grid[21][3] = cells(1);
        grid[23][9] = cells(1);
        const packed = decoder.decodeSnapshot(encoder.encodeSnapshot(base));
        const first = packed.players[0];
        expect(first).toMatchObject(stream);
        const ids = (player) => player.lockedPieces.map((piece) => piece.pieceId);
        const [a, b] = ids(first);
        expect(a).not.toBe(b);
        expect(ids(first)).toEqual([a, b, a, a, a]);
        const changed = structuredClone(base);
        changed.players[0].grid[20][3].id = 1;
        const decoded = decoder.decodeDeltaSnapshot(encoder.encodeDeltaSnapshot(changed, base), packed);
        expect(ids(decoded.players[0])).toEqual([a, a, a, a, a]);
        expect(ids(first)).toEqual([a, b, a, a, a]);
    });

    it('changes the cursor independently of the preview and pays nothing on motion-only deltas', () => {
        const base = makeSnapshot([makePlayer(stream)]);
        const baseline = decoder.decodeSnapshot(encoder.encodeSnapshot(base));
        const current = structuredClone(base);
        current.players[0].dropCounter++;
        const motion = encoder.encodeDeltaSnapshot(current, base);
        const quiet = decoder.decodeDeltaSnapshot(motion, baseline);
        expect(quiet.players[0]).toMatchObject(stream);
        current.players[0].pieceCursor = 233279;
        const advance = encoder.encodeDeltaSnapshot(current, base);
        expect(advance.byteLength - motion.byteLength).toBe(9);
        const decoded = decoder.decodeDeltaSnapshot(advance, baseline);
        expect(decoded.players[0].pieceCursor).toBe(233279);
        expect(baseline.players[0].pieceCursor).toBe(0);
        expect(encode(makePlayer(stream)).byteLength - encode(makePlayer()).byteLength).toBe(8);
    });

    it('omits only the empty prefix and rejects an out-of-range first row', () => {
        const player = makePlayer();
        const emptySize = encode(player).byteLength;
        for (let y = GRID_ROWS - 1; y >= 0; y--) {
            player.grid[y][9] = cells(1);
            const bytes = encode(player);
            expect(bytes.byteLength).toBe(emptySize + (GRID_ROWS - y) * 5);
            const [decoded] = decoder.decodeSnapshot(bytes).players;
            expect(decoded.grid).toHaveLength(GRID_ROWS);
            expect(decoded.grid.flat().filter(Boolean)).toHaveLength(GRID_ROWS - y);
            expect(decoded.grid[y][9].type).toBe('T');
        }
        const invalid = new DataView(Uint8Array.of(25).buffer);
        expect(() => decoder._decodeGrid(invalid, 0)).toThrow(/invalid first occupied row/);
    });

    it('rejects invalid continuation tags, invalid cursors, bad references and truncated data', () => {
        const player = makePlayer(stream);
        player.grid[23][9] = cells(1);
        const bytes = new Uint8Array(encode(player));
        // Last group byte precedes four blind bytes and the winner flag.
        const group = bytes.length - 6;
        const tag = group - 9;
        for (const [index, value] of [[tag, 2], [tag + 3, 255], [group, 1], [group, 2], [group, 3]]) {
            const bad = bytes.slice();
            bad[index] = value;
            expect(() => decoder.decodeSnapshot(bad.buffer)).toThrow(/Malformed binary snapshot/);
        }
        for (let length = tag; length <= group; length++) {
            expect(() => decoder.decodeSnapshot(bytes.slice(0, length).buffer)).toThrow(/continuation/);
        }
    });
});

describe('binary snapshot encoding', () => {
    it('round-trips a full snapshot preserving identity, stats, phase and tick', () => {
        const encoder = getBinaryEncoder();
        const decoder = getBinaryDecoder();

        const grid = emptyGrid();
        grid[23][0] = { type: 'I' };
        grid[23][1] = { type: 'O' };
        grid[22][5] = { type: 'GARBAGE' };

        const snapshot = makeSnapshot([
            makePlayer({ steamId: '1000', name: 'Alpha', grid }),
            makePlayer({
                steamId: '2000', name: 'Bravo', score: 777, lines: 9, level: 2, frags: 0, isAlive: false,
            }),
        ]);

        const decoded = decoder.decodeSnapshot(encoder.encodeSnapshot(snapshot));

        expect(decoded.gamePhase).toBe('playing');
        expect(decoded.tick).toBe(99);
        expect(decoded.simTick).toBe(1234);
        expect(decoded.snapshotSeq).toBe(56);
        expect(decoded.players).toHaveLength(2);

        const [a, b] = decoded.players;
        expect(a.steamId).toBe('1000');
        expect(a.name).toBe('Alpha');
        expect(a.score).toBe(12345);
        expect(a.lines).toBe(42);
        expect(a.level).toBe(5);
        expect(a.frags).toBe(3);
        expect(a.isAlive).toBe(true);
        expect(a.garbagePending).toBe(2);

        expect(b.steamId).toBe('2000');
        expect(b.score).toBe(777);
        expect(b.isAlive).toBe(false);

        // Grid occupancy survives: occupied cells decode to objects with the right
        // type; empty cells decode to null.
        expect(a.grid[23][0]).toMatchObject({ type: 'I' });
        expect(a.grid[23][1]).toMatchObject({ type: 'O' });
        expect(a.grid[22][5]).toMatchObject({ type: 'GARBAGE' });
        expect(a.grid[0][0]).toBeNull();
    });

    it('round-trips a delta snapshot, updating changed stats and keeping identity', () => {
        const encoder = getBinaryEncoder();
        const decoder = getBinaryDecoder();

        const baseline = makeSnapshot([makePlayer({ steamId: '1000', name: 'Alpha', score: 100 })]);
        const current = makeSnapshot([makePlayer({ steamId: '1000', name: 'Alpha', score: 250 })]);
        current.tick = 100;
        current.simTick = 1235;
        current.snapshotSeq = 57;

        const deltaBuffer = encoder.encodeDeltaSnapshot(current, baseline);
        expect(deltaBuffer).not.toBeNull();

        const decoded = decoder.decodeDeltaSnapshot(
            deltaBuffer,
            decoder.decodeSnapshot(encoder.encodeSnapshot(baseline)),
        );
        expect(decoded.simTick).toBe(1235);
        expect(decoded.snapshotSeq).toBe(57);
        expect(decoded.players[0].steamId).toBe('1000');
        expect(decoded.players[0].name).toBe('Alpha'); // identity carried from baseline
        expect(decoded.players[0].score).toBe(250); // changed stat applied
    });

    it('normalizes full and delta next-piece queues to the same string shape', () => {
        const encoder = getBinaryEncoder();
        const decoder = getBinaryDecoder();
        const baseline = makeSnapshot([makePlayer({ nextPieces: ['I', 'O', 'T'] })]);
        const current = makeSnapshot([makePlayer({ nextPieces: ['Z', 'S', 'J'] })]);
        current.tick = 100;

        const full = decoder.decodeSnapshot(encoder.encodeSnapshot(current));
        const delta = decoder.decodeDeltaSnapshot(
            encoder.encodeDeltaSnapshot(current, baseline),
            decoder.decodeSnapshot(encoder.encodeSnapshot(baseline)),
        );

        expect(full.players[0].nextPieces).toEqual(['Z', 'S', 'J']);
        expect(delta.players[0].nextPieces).toEqual(full.players[0].nextPieces);
        expect(delta.players[0].nextPieces.every((piece) => typeof piece === 'string')).toBe(true);
    });

    it('rejects JSON fallback payloads that do not satisfy the snapshot envelope', () => {
        const decoder = getBinaryDecoder();
        const malformed = new TextEncoder().encode(JSON.stringify({ arbitrary: true })).buffer;
        const plausible = new TextEncoder().encode(JSON.stringify({
            players: [],
            gamePhase: 'bogus',
            winner: null,
            timestamp: 0,
            tick: 1,
            simTick: 1,
            snapshotSeq: 1,
        })).buffer;
        const error = vi.spyOn(console, 'error').mockImplementation(() => {});

        expect(decoder.decodeSnapshot(malformed)).toBeNull();
        expect(decoder.decodeSnapshot(plausible)).toBeNull();
        expect(error).toHaveBeenCalledTimes(2);
        error.mockRestore();
    });

    it('rejects malformed nested JSON fallback data and protocol-bound violations', () => {
        const decoder = getBinaryDecoder();
        const valid = makeSnapshot([makePlayer()]);
        const malformed = [];

        const badGridDimensions = structuredClone(valid);
        badGridDimensions.players[0].grid = [[null]];
        malformed.push(badGridDimensions);

        const badGridCell = structuredClone(valid);
        badGridCell.players[0].grid[0][0] = 42;
        malformed.push(badGridCell);

        const badGarbage = structuredClone(valid);
        badGarbage.players[0].garbageEntries = [{ type: 'line', holeMask: 'left' }];
        malformed.push(badGarbage);

        const badLockedShape = structuredClone(valid);
        badLockedShape.players[0].lockedPieces = [{ shape: ['bad'], x: 0, y: 0 }];
        malformed.push(badLockedShape);

        const tooManyNextPieces = structuredClone(valid);
        tooManyNextPieces.players[0].nextPieces = Array.from({ length: 33 }, () => 'I');
        malformed.push(tooManyNextPieces);

        const tooManyPlayers = makeSnapshot(Array.from({ length: 9 }, (_, index) => makePlayer({
            steamId: String(index),
        })));
        malformed.push(tooManyPlayers);

        const error = vi.spyOn(console, 'error').mockImplementation(() => {});
        for (const payload of malformed) {
            const { buffer } = new TextEncoder().encode(JSON.stringify(payload));
            expect(decoder.decodeSnapshot(buffer)).toBeNull();
        }
        expect(error).toHaveBeenCalledTimes(malformed.length);
        error.mockRestore();
    });

    it('accepts a valid bounded JSON fallback snapshot', () => {
        const decoder = getBinaryDecoder();
        const snapshot = makeSnapshot([makePlayer({
            // Connected board components are not restricted to tetromino
            // dimensions; a placed garbage row can legitimately be 10 wide.
            lockedPieces: [{
                type: 'GARBAGE',
                shape: [[1, 1, 1, 1, 1, 1, 1, 1, 1, 1]],
                x: 0,
                y: 23,
            }],
        })]);
        const { buffer } = new TextEncoder().encode(JSON.stringify(snapshot));
        const expected = structuredClone(snapshot);
        delete expected.players[0].lastInputSeq;

        expect(decoder.decodeSnapshot(buffer)).toEqual(expected);
    });

    it('keeps authoritative metadata out of the packed v7 body', () => {
        const encoder = getBinaryEncoder();
        const decoder = getBinaryDecoder();
        const snapshot = {
            ...makeSnapshot([makePlayer({
                lastInputSeq: 9,
                lastAttackerId: '2000',
                lockSeq: 4,
            })]),
            roundGeneration: 3,
            migrationEpoch: 2,
            digest: 'digest-99',
            hotPotatoState: { enabled: true, holderId: '1000' },
        };

        const rawV7 = decoder.decodeSnapshot(encoder.encodeSnapshot(snapshot));

        expect(rawV7).not.toHaveProperty('roundGeneration');
        expect(rawV7).not.toHaveProperty('migrationEpoch');
        expect(rawV7).not.toHaveProperty('digest');
        expect(rawV7).not.toHaveProperty('hotPotatoState');
        expect(rawV7.players[0]).not.toHaveProperty('lastInputSeq');
        expect(rawV7.players[0]).not.toHaveProperty('lastAttackerId');
        expect(rawV7.players[0]).not.toHaveProperty('lockSeq');
    });

    it('decodes a falling piece turned to its rotation, so opponents see it as it is', () => {
        const encoder = getBinaryEncoder();
        const decoder = getBinaryDecoder();
        const verticalI = [[0, 0, 1, 0], [0, 0, 1, 0], [0, 0, 1, 0], [0, 0, 1, 0]];
        const sample = (rotation) => makeSnapshot([makePlayer({
            currentPiece: {
                type: 'I', shapeKey: 'I', x: 3, y: 2, rotation,
            },
        })]);

        const turned = decoder.decodeSnapshot(encoder.encodeSnapshot(sample(1))).players[0].currentPiece;
        expect(turned.rotation).toBe(1);
        expect(turned.shape).toEqual(verticalI);

        // A delta carries the turn as well, and a spawn-orientation piece stays as it was.
        const baseline = sample(0);
        const delta = decoder.decodeDeltaSnapshot(encoder.encodeDeltaSnapshot(sample(1), baseline), baseline);
        expect(delta.players[0].currentPiece.shape).toEqual(verticalI);
        const flat = decoder.decodeSnapshot(encoder.encodeSnapshot(baseline)).players[0].currentPiece;
        expect(flat.shape).toEqual([[0, 0, 0, 0], [1, 1, 1, 1], [0, 0, 0, 0], [0, 0, 0, 0]]);

        const tJ = makeSnapshot([makePlayer({
            currentPiece: {
                type: 'T', shapeKey: 'T', x: 4, y: 5, rotation: 2,
            },
        })]);
        expect(decoder.decodeSnapshot(encoder.encodeSnapshot(tJ)).players[0].currentPiece.shape)
            .toEqual([[0, 1, 0], [1, 1, 1], [0, 0, 0]]);
    });

    it('round-trips awaitingSpawn so a late joiner is not mistaken for ELIMINATED (v6)', () => {
        const encoder = getBinaryEncoder();
        const decoder = getBinaryDecoder();

        // A drop-in late joiner is isAlive:false (the loop skips them until next round) but
        // awaitingSpawn:true — the wire MUST carry this bit or peers render them as eliminated.
        const snapshot = makeSnapshot([
            makePlayer({
                steamId: '1000', name: 'Alive', isAlive: true, awaitingSpawn: false,
            }),
            makePlayer({
                steamId: '2000', name: 'LateJoiner', isAlive: false, awaitingSpawn: true,
            }),
            makePlayer({
                steamId: '3000', name: 'Eliminated', isAlive: false, awaitingSpawn: false,
            }),
        ]);

        const decoded = decoder.decodeSnapshot(encoder.encodeSnapshot(snapshot));
        const [alive, late, dead] = decoded.players;

        expect(alive.awaitingSpawn).toBe(false);
        expect(late.isAlive).toBe(false);
        expect(late.awaitingSpawn).toBe(true); // the distinguishing bit
        expect(dead.isAlive).toBe(false);
        expect(dead.awaitingSpawn).toBe(false);
    });

    it('round-trips an awaitingSpawn flip (true→false) through a delta snapshot (v6)', () => {
        const encoder = getBinaryEncoder();
        const decoder = getBinaryDecoder();

        // Baseline: late joiner waiting. Current: they spawned this round (awaitingSpawn cleared,
        // alive). The STATS delta must re-send the bit so the opponent's "NEXT ROUND" overlay clears.
        const baseline = makeSnapshot([makePlayer({ steamId: '1000', isAlive: false, awaitingSpawn: true })]);
        const current = makeSnapshot([makePlayer({ steamId: '1000', isAlive: true, awaitingSpawn: false })]);
        current.tick = 100;

        const deltaBuffer = encoder.encodeDeltaSnapshot(current, baseline);
        expect(deltaBuffer).not.toBeNull();

        const decoded = decoder.decodeDeltaSnapshot(
            deltaBuffer,
            decoder.decodeSnapshot(encoder.encodeSnapshot(baseline)),
        );
        expect(decoded.players[0].isAlive).toBe(true);
        expect(decoded.players[0].awaitingSpawn).toBe(false);
    });

    it('round-trips per-garbage-row attacker color so placed garbage shows the attacker color (v7 full)', () => {
        const encoder = getBinaryEncoder();
        const decoder = getBinaryDecoder();

        // Two garbage rows from DIFFERENT attackers — green and red. The packed 4-bit grid only
        // carries cell TYPE, so without the v7 row-color section these decode to generic grey
        // (the bug: opponent boards showed grey garbage while the side meter showed the color).
        const grid = emptyGrid();
        for (let x = 0; x < GRID_COLS; x++) {
            if (x !== 3) grid[23][x] = { type: 'GARBAGE', color: '#00e676' }; // green attacker
            if (x !== 7) grid[22][x] = { type: 'GARBAGE', color: '#ff1744' }; // red attacker
        }

        const decoded = decoder.decodeSnapshot(encoder.encodeSnapshot(makeSnapshot([
            makePlayer({ steamId: '1000', grid }),
        ])));
        const dgrid = decoded.players[0].grid;

        expect(dgrid[23][0].type).toBe('GARBAGE');
        expect(dgrid[23][0].color).toBe('#00e676'); // green row kept
        expect(dgrid[22][0].color).toBe('#ff1744'); // red row kept (distinct from green)
        expect(dgrid[23][3]).toBeNull(); // the hole
    });

    it('preserves colour runs across holes, grey and clean cells after a cascade', () => {
        const grid = emptyGrid();
        grid[22][1] = { type: 'GARBAGE', color: '#808080' };
        grid[22][3] = { type: 'CLEAN_GARBAGE', color: '#00e676' };
        grid[22][4] = { type: 'I' };
        grid[22][6] = { type: 'garbage', color: '#ff1744' };
        grid[22][7] = { type: 'GARBAGE', color: '#ff1744' };
        grid[22][9] = { type: 'GARBAGE', color: '#808080' };
        const encoder = getBinaryEncoder();
        const encode = (board) => encoder.encodeSnapshot(makeSnapshot([makePlayer({ grid: board })]));
        const bytes = encode(grid);
        const [player] = getBinaryDecoder().decodeSnapshot(bytes).players;
        expect(player.grid[22][2]).toBeNull();
        expect(player.grid[22][4].type).toBe('I');
        const colors = [1, 3, 6, 7, 9].map((x) => grid[22][x].color);
        expect([1, 3, 6, 7, 9].map((x) => player.grid[22][x].color)).toEqual(colors);
        expect(player.lockedPieces.filter((piece) => piece.type !== 'I').map((piece) => piece.color)).toEqual(colors);
        // Three changes including the return to default grey, at four bytes each.
        const uncoloured = emptyGrid();
        uncoloured[22][4] = { type: 'I' };
        expect(bytes.byteLength - encode(uncoloured).byteLength).toBe(12);
    });

    it('sends a delta for a colour-only change without repainting the baseline', () => {
        const encoder = getBinaryEncoder();
        const decoder = getBinaryDecoder();
        const baseline = makeSnapshot([makePlayer()]);
        baseline.players[0].grid[23][9] = { type: 'GARBAGE', color: '#00e676' };
        const current = structuredClone(baseline);
        current.tick++;
        current.players[0].grid[23][9].color = '#ff1744';
        const packed = decoder.decodeSnapshot(encoder.encodeSnapshot(baseline));
        const decoded = decoder.decodeDeltaSnapshot(encoder.encodeDeltaSnapshot(current, baseline), packed);
        expect(decoded.players[0].grid[23][9].color).toBe('#ff1744');
        expect(packed.players[0].grid[23][9].color).toBe('#00e676');
    });

    it('fits all 240 colour changes and keeps uniform rows at four bytes each', () => {
        const encoder = getBinaryEncoder();
        const encode = (board) => encoder.encodeSnapshot(makeSnapshot([makePlayer({ grid: board })]));
        const grid = emptyGrid().map((row) => row.map(() => ({ type: 'GARBAGE', color: '#00e676' })));
        const uncoloured = emptyGrid();
        uncoloured[0][0] = { type: 'O' };
        const base = encode(uncoloured).byteLength;
        expect(encode(grid).byteLength - base).toBe(24 * 4);
        grid.forEach((row) => row.forEach((cell, x) => { if (x % 2) cell.color = '#ff1744'; }));
        const bytes = encode(grid);
        expect(bytes.byteLength - base).toBe(240 * 4);
        const [player] = getBinaryDecoder().decodeSnapshot(bytes).players;
        expect(player.grid.map((row) => row.map((c) => c.color))).toEqual(grid.map((row) => row.map((c) => c.color)));
    });

    it('round-trips garbage row color through a delta when the grid changes (v7 delta)', () => {
        const encoder = getBinaryEncoder();
        const decoder = getBinaryDecoder();

        const baseline = makeSnapshot([makePlayer({ steamId: '1000', grid: emptyGrid() })]);
        const grid = emptyGrid();
        for (let x = 0; x < GRID_COLS; x++) {
            if (x !== 5) grid[23][x] = { type: 'GARBAGE', color: '#2979ff' }; // blue attacker
        }
        const current = makeSnapshot([makePlayer({ steamId: '1000', grid })]);
        current.tick = 100;

        const deltaBuffer = encoder.encodeDeltaSnapshot(current, baseline);
        expect(deltaBuffer).not.toBeNull();
        const decoded = decoder.decodeDeltaSnapshot(
            deltaBuffer,
            decoder.decodeSnapshot(encoder.encodeSnapshot(baseline)),
        );
        expect(decoded.players[0].grid[23][0].color).toBe('#2979ff');
    });

    it('peekDeltaBaselineTick reports the baseline a delta was diffed against (and null for a full)', () => {
        const encoder = getBinaryEncoder();
        const decoder = getBinaryDecoder();

        // Delta diffed against a baseline at tick 99 must report 99 — this is the
        // classifier the receiver uses to drop superseded stragglers WITHOUT decoding
        // (a newer reliable keyframe overtaking queued unreliable deltas) instead of
        // throwing a "baseline mismatch" + resync storm.
        const baseline = makeSnapshot([makePlayer({ steamId: '1000', score: 100 })]); // tick 99
        const current = makeSnapshot([makePlayer({ steamId: '1000', score: 250 })]);
        current.tick = 107;
        const deltaBuffer = encoder.encodeDeltaSnapshot(current, baseline);

        expect(decoder.peekDeltaBaselineTick(deltaBuffer)).toBe(99);
        // A FULL snapshot is not a delta → null (caller must not treat it as one).
        const fullBuffer = encoder.encodeSnapshot(current);
        expect(decoder.peekDeltaBaselineTick(fullBuffer)).toBeNull();
    });

    it('requires the complete baseline roster even when the delta contains fewer players', () => {
        const one = makeSnapshot([makePlayer()]);
        const two = makeSnapshot([...one.players, makePlayer({ steamId: '2000' })]);
        const packet = getBinaryEncoder().encodeDeltaSnapshot(one, one);
        const decoder = getBinaryDecoder();

        expect(() => decoder.decodeDeltaSnapshot(packet, two)).toThrow(/player count/i);
        expect(decoder.decodeDeltaSnapshot(packet, one).players).toHaveLength(1);
    });

    it('checks a tick-zero baseline just like any other keyframe', () => {
        const encoder = getBinaryEncoder();
        const decoder = getBinaryDecoder();
        const later = makeSnapshot([makePlayer()]);
        const initial = { ...later, tick: 0 };
        const latePacket = encoder.encodeDeltaSnapshot(later, later);
        const firstPacket = encoder.encodeDeltaSnapshot(later, initial);

        expect(() => decoder.decodeDeltaSnapshot(latePacket, initial)).toThrow(/baseline mismatch/i);
        expect(decoder.decodeDeltaSnapshot(firstPacket, initial).tick).toBe(later.tick);
    });

    it('rejects a different packed-body format instead of interpreting it under v7', () => {
        const encoder = getBinaryEncoder();
        const decoder = getBinaryDecoder();
        const baseline = makeSnapshot([makePlayer({ steamId: '1000', score: 100 })]);
        const current = makeSnapshot([makePlayer({ steamId: '1000', score: 250 })]);
        const full = new Uint8Array(encoder.encodeSnapshot(baseline));
        const delta = new Uint8Array(encoder.encodeDeltaSnapshot(current, baseline));
        full[4] = 6;
        delta[4] = 6;

        expect(() => decoder.decodeSnapshot(full.buffer)).toThrow(/version mismatch/);
        expect(() => decoder.decodeDeltaSnapshot(delta.buffer, baseline)).toThrow(/version mismatch/);
    });

    it('rejects trailing bytes after otherwise valid full and delta v7 bodies', () => {
        const encoder = getBinaryEncoder();
        const decoder = getBinaryDecoder();
        const baseline = makeSnapshot([makePlayer({ steamId: '1000', score: 100 })]);
        const current = makeSnapshot([makePlayer({ steamId: '1000', score: 250 })]);
        current.tick = 100;
        current.simTick = 1235;
        current.snapshotSeq = 57;

        const baselineBody = encoder.encodeSnapshot(baseline);
        const decodedBaseline = decoder.decodeSnapshot(baselineBody);
        const fullBody = encoder.encodeSnapshot(current);
        const deltaBody = encoder.encodeDeltaSnapshot(current, baseline);

        expect(decoder.decodeSnapshot(fullBody)).toMatchObject({
            tick: 100,
            simTick: 1235,
            snapshotSeq: 57,
        });
        expect(decoder.decodeDeltaSnapshot(deltaBody, decodedBaseline)).toMatchObject({
            tick: 100,
            simTick: 1235,
            snapshotSeq: 57,
        });
        expect(() => decoder.decodeSnapshot(appendTrailingByte(fullBody)))
            .toThrow(/trailing bytes/);
        expect(() => decoder.decodeDeltaSnapshot(
            appendTrailingByte(deltaBody),
            decodedBaseline,
        )).toThrow(/trailing bytes/);
    });

    it('returns null for a delta when the player roster changes (forcing a full snapshot)', () => {
        const encoder = getBinaryEncoder();
        const baseline = makeSnapshot([makePlayer({ steamId: '1000' })]);
        const current = makeSnapshot([makePlayer({ steamId: '1000' }), makePlayer({ steamId: '2000' })]);
        expect(encoder.encodeDeltaSnapshot(current, baseline)).toBeNull();
    });

    it('round-trips garbage entries with the full 10-bit hole mask, variant and isLastInBurst', () => {
        const encoder = getBinaryEncoder();
        const decoder = getBinaryDecoder();

        // Hole columns include 8 and 9 — exactly the bits the old 8-bit mask
        // truncated, which garbled garbage on peer victims (the board is 10 cols).
        const holeMask = 0b1100000101; // cols 0,2,8,9 → 773, needs 10 bits
        const snapshot = makeSnapshot([makePlayer({
            steamId: '1000',
            garbageEntries: [
                {
                    type: 'line',
                    attackerId: '2000',
                    color: '#3b82f6', // attacker's player color — must survive the wire
                    holeMask,
                    variant: 'clean',
                    isLastInBurst: true,
                    attackId: 'r3-a42',
                    attackSeq: 42,
                    lineIndex: 0,
                    createdSimTick: 123,
                    sourceSimTick: 120,
                    sourceLockSeq: 9,
                    applyAfterLockSeq: 4,
                },
                {
                    type: 'line',
                    attackerId: '2000',
                    holeMask: 0x0F,
                    variant: 'normal',
                    isLastInBurst: false,
                    attackId: 'r3-a42',
                    attackSeq: 42,
                    lineIndex: 1,
                    createdSimTick: 123,
                    sourceSimTick: 120,
                    sourceLockSeq: 9,
                    applyAfterLockSeq: 4,
                },
            ],
        })]);

        const decoded = decoder.decodeSnapshot(encoder.encodeSnapshot(snapshot));
        const entries = decoded.players[0].garbageEntries;
        expect(entries).toHaveLength(2);
        expect(entries[0].holeMask).toBe(holeMask); // NOT truncated to 0x05
        expect(entries[0].variant).toBe('clean');
        expect(entries[0].isLastInBurst).toBe(true);
        expect(entries[0]).toMatchObject({
            attackId: 'r3-a42',
            attackSeq: 42,
            lineIndex: 0,
            createdSimTick: 123,
            sourceSimTick: 120,
            sourceLockSeq: 9,
            applyAfterLockSeq: 4,
        });
        expect(entries[1].holeMask).toBe(0x0F);
        expect(entries[1].variant).toBe('normal');
        expect(entries[1].isLastInBurst).toBe(false);
        expect(entries[1].lineIndex).toBe(1);
        // v5: each garbage row carries the attacker's player color so victims see
        // sender-colored garbage (parity with local MP), not a uniform grey.
        expect(entries[0].color).toBe('#3b82f6');
        // entry[1] had no color → all-zero RGB decodes back to undefined (renderer greys it).
        expect(entries[1].color).toBeUndefined();
    });

    it('round-trips hidden cells and blind ticks on queue entries (v8)', () => {
        const encoder = getBinaryEncoder();
        const decoder = getBinaryDecoder();
        const blind = { clockMs: 37.25, pieceTicks: 30, cells: [[230, 12], [231, 255]] };
        const snapshot = makeSnapshot([makePlayer({
            steamId: '1000',
            blind,
            garbageEntries: [
                {
                    type: 'blind', attackerId: '2000', ticks: 30, attackId: 'a1', lineIndex: 0,
                },
                {
                    type: 'full_blind', attackerId: '2000', ticks: 255, attackId: 'a1', lineIndex: 1,
                },
            ],
        })]);

        const decoded = decoder.decodeSnapshot(encoder.encodeSnapshot(snapshot)).players[0];

        expect(decoded.blind).toEqual(blind);
        expect(decoded.garbageEntries.map((entry) => [entry.type, entry.ticks, entry.lineIndex]))
            .toEqual([['blind', 30, 0], ['full_blind', 255, 1]]);
    });

    it('sends hidden cells in a delta only when a cell or the waiting piece blind changed', () => {
        const encoder = getBinaryEncoder();
        const decoder = getBinaryDecoder();
        const blind = (clockMs, ticks) => ({ clockMs, pieceTicks: 0, cells: [[230, ticks]] });
        const baseline = makeSnapshot([makePlayer({ steamId: '1000', blind: blind(10, 12) })]);
        const clockOnly = makeSnapshot([makePlayer({ steamId: '1000', blind: blind(90, 12) })]);
        const ticked = makeSnapshot([makePlayer({ steamId: '1000', blind: blind(4, 11) })]);

        const quiet = encoder.encodeDeltaSnapshot(clockOnly, baseline);
        expect(decoder.decodeDeltaSnapshot(quiet, baseline).players[0].blind).toEqual(blind(10, 12));
        const sent = encoder.encodeDeltaSnapshot(ticked, baseline);
        expect(sent.byteLength).toBeGreaterThan(quiet.byteLength);
        expect(decoder.decodeDeltaSnapshot(sent, baseline).players[0].blind).toEqual(blind(4, 11));
    });

    it('lowercases and zero-pads odd garbage colors through the 3-byte RGB field', () => {
        const encoder = getBinaryEncoder();
        const decoder = getBinaryDecoder();
        const snapshot = makeSnapshot([makePlayer({
            steamId: '1000',
            garbageEntries: [
                {
                    type: 'line', attackerId: '2000', color: '#0A0B0C', holeMask: 1, lineIndex: 0,
                },
                {
                    type: 'line', attackerId: '2000', color: '#FFFFFF', holeMask: 1, lineIndex: 1,
                },
            ],
        })]);
        const decoded = decoder.decodeSnapshot(encoder.encodeSnapshot(snapshot));
        const entries = decoded.players[0].garbageEntries;
        expect(entries[0].color).toBe('#0a0b0c'); // low bytes preserved + zero-padded
        expect(entries[1].color).toBe('#ffffff');
    });

    it('encodes a full 8-player snapshot far smaller than JSON', () => {
        const players = Array.from({ length: 8 }, (_, i) => makePlayer({ steamId: String(1000 + i) }));
        const { jsonSize, binarySize, reduction } = compareEncodingSizes(makeSnapshot(players));
        expect(binarySize).toBeLessThan(jsonSize);
        expect(reduction).toBeGreaterThan(50); // percent
    });
});
