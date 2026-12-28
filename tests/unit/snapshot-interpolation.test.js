import { describe, expect, it } from 'vitest';
import { SHAPES } from '../../src/core/constants.js';
import { SnapshotInterpolator } from '../../src/core/network/snapshot-interpolation.js';

function makeSnapshot({
    snapshotSeq,
    simTick,
    receivedAt,
    x,
    roundGeneration = 1,
}) {
    return {
        snapshotSeq,
        simTick,
        roundGeneration,
        timestamp: receivedAt,
        players: [{
            steamId: 'remote',
            currentPiece: {
                type: 'I',
                shape: [[1, 1, 1, 1]],
                x,
                y: 0,
                rotation: 0,
                color: '#00ffff',
            },
            grid: [],
        }],
    };
}

function samplePair(from, to, elapsed = 10) {
    const interpolator = new SnapshotInterpolator({ interpolationDelay: 90 });
    [from, to].forEach((player, index) => {
        const timestamp = 1000 + index * 40;
        interpolator.addSnapshot({
            timestamp,
            snapshotSeq: index + 1,
            players: [{ steamId: 'remote', ...player }],
        }, { receivedAt: timestamp });
    });
    return interpolator.getInterpolatedState('remote', 1090 + elapsed);
}

describe('SnapshotInterpolator', () => {
    it('borrows discrete frames and keeps the motion scratch separate from the network state', () => {
        const samples = new SnapshotInterpolator({ interpolationDelay: 90 });
        const push = (index, x, lockSeq, clearing = false) => {
            const frame = makeSnapshot({
                snapshotSeq: index, simTick: index * 2, receivedAt: index * 40, x,
            });
            const player = frame.players[0];
            player.lockSeq = lockSeq;
            player.blind = index === 2;
            if (clearing) player.currentPiece = null;
            Object.freeze(player.currentPiece);
            Object.freeze(player);
            samples.addSnapshot(frame);
            return player;
        };
        push(1, 2, 0);
        const still = push(2, 2, 0);
        expect(samples.getInterpolatedState('remote', 150)).toBe(still);
        expect(still.blind).toBe(true);
        const moved = push(3, 4, 0);
        const midway = samples.getInterpolatedState('remote', 190);
        expect(midway.currentPiece.x).toBe(3);
        expect(midway.blind).toBe(false);
        expect(moved.currentPiece.x).toBe(4);
        const locked = push(4, 3, 1);
        expect(samples.getInterpolatedState('remote', 230)).toBe(locked);
        const clearing = push(5, 0, 1, true);
        expect(samples.getInterpolatedState('remote', 270)).toBe(clearing);
        expect(still.currentPiece.x).toBe(2);
        expect(locked.currentPiece.x).toBe(3);
    });

    it('applies a floor kick with its rotation so the upright I stays on the board', () => {
        const before = {
            type: 'I', shape: SHAPES.I, rotation: 0, x: 0, y: 21,
        };
        const after = {
            type: 'I', shape: SHAPES.I.map(() => [0, 0, 1, 0]), rotation: 1, x: 1, y: 19,
        };
        const frame = samplePair({ currentPiece: before }, { currentPiece: after });
        expect(frame.currentPiece).toEqual(after);
    });

    it.each([
        [{ lockSeq: 17 }, { lockSeq: 18 }],
        [{ piecesPlaced: 18 }, { piecesPlaced: 19 }],
        [{ lockSeq: 0 }, {}],
    ])('draws the new O at spawn on the new grid across a lock (%j → %j)', (a, b) => {
        const before = {
            type: 'O', shape: SHAPES.O, rotation: 0, x: 1, y: 6,
        };
        const after = { ...before, x: 4, y: 2 };
        const grid = Array.from({ length: 24 }, () => Array(10).fill(0));
        grid[6][2] = 1;
        const frame = samplePair({ ...a, currentPiece: before }, { ...b, currentPiece: after, grid });
        expect(frame.grid).toBe(grid);
        expect(frame.currentPiece).toEqual(after);
    });

    it.each([
        [1, 2, 1],
        [7, 6, 8],
    ])('keeps a falling O clear of the ledge it just left at x=%i', (x, toX, ledgeX) => {
        const before = {
            type: 'O', shape: SHAPES.O, rotation: 0, x, y: 6,
        };
        const after = { ...before, x: toX, y: 8 };
        const grid = Array.from({ length: 24 }, () => Array(10).fill(0));
        grid[8][ledgeX] = 1;
        const frame = samplePair({ currentPiece: before, grid }, { currentPiece: after, grid });
        const left = Math.round(frame.currentPiece.x);
        const bottom = Math.round(frame.currentPiece.y) + 1;
        expect(grid[bottom].slice(left, left + 2)).toEqual([0, 0]);
    });

    it('checks between half-cell crossings when sliding left under an overhang', () => {
        const before = {
            type: 'O', shape: SHAPES.O, rotation: 0, x: 5, y: 8,
        };
        const after = { ...before, x: 4, y: 10 };
        const grid = Array.from({ length: 24 }, () => Array(10).fill(0));
        grid[9][4] = 1;
        // The poses at 20 and 30 ms are clear, but (4, 9) at 25 ms is occupied.
        const frame = samplePair({ currentPiece: before, grid }, { currentPiece: after, grid }, 25);
        expect(frame.currentPiece).toEqual(after);
    });

    it('keeps a clear diagonal smooth with an occupied cell outside its path', () => {
        const before = {
            type: 'O', shape: SHAPES.O, rotation: 0, x: 1, y: 6,
        };
        const grid = Array.from({ length: 24 }, () => Array(10).fill(0));
        grid[8][1] = 1;
        const state = {
            lockSeq: 0, piecesPlaced: 1, currentPiece: before, grid,
        };
        const frame = samplePair(state, { ...state, currentPiece: { ...before, x: 3, y: 7 } });
        expect(frame.currentPiece).toMatchObject({ x: 1.5, y: 6.25 });
    });

    it('can drive interpolation from simTick instead of jittery arrival spacing', () => {
        const interpolator = new SnapshotInterpolator({
            adaptive: true,
            interpolationDelay: 20,
            minInterpolationDelay: 20,
            maxInterpolationDelay: 100,
            jitterSafetyMultiplier: 0,
            simTickMs: 10,
        });

        interpolator.addSnapshot(makeSnapshot({
            snapshotSeq: 1, simTick: 100, receivedAt: 1000, x: 0,
        }), { receivedAt: 1000 });
        interpolator.addSnapshot(makeSnapshot({
            snapshotSeq: 2, simTick: 102, receivedAt: 1060, x: 2,
        }), { receivedAt: 1060 });
        interpolator.addSnapshot(makeSnapshot({
            snapshotSeq: 3, simTick: 104, receivedAt: 1080, x: 4,
        }), { receivedAt: 1080 });

        const rendered = interpolator.getInterpolatedState('remote', 1050);

        expect(rendered.currentPiece.x).toBeCloseTo(3, 5);
        expect(interpolator.getStats('remote').jitterMs).toBeGreaterThan(0);
    });

    it('raises adaptive delay when arrival jitter exceeds the host timeline gap', () => {
        const interpolator = new SnapshotInterpolator({
            adaptive: true,
            interpolationDelay: 20,
            minInterpolationDelay: 20,
            maxInterpolationDelay: 50,
            jitterSafetyMultiplier: 2,
            jitterEwmaAlpha: 1,
            simTickMs: 10,
        });

        interpolator.addSnapshot(makeSnapshot({
            snapshotSeq: 1, simTick: 0, receivedAt: 1000, x: 0,
        }), { receivedAt: 1000 });
        interpolator.addSnapshot(makeSnapshot({
            snapshotSeq: 2, simTick: 2, receivedAt: 1100, x: 2,
        }), { receivedAt: 1100 });

        const stats = interpolator.getStats('remote');
        expect(stats.jitterMs).toBeCloseTo(80, 5);
        expect(stats.interpolationDelay).toBe(50);
    });

    it('drops older sequence numbers without disturbing the accepted buffer', () => {
        const interpolator = new SnapshotInterpolator({
            adaptive: true,
            interpolationDelay: 20,
            minInterpolationDelay: 20,
            simTickMs: 10,
        });

        interpolator.addSnapshot(makeSnapshot({
            snapshotSeq: 2, simTick: 100, receivedAt: 1000, x: 2,
        }), { receivedAt: 1000 });
        interpolator.addSnapshot(makeSnapshot({
            snapshotSeq: 1, simTick: 101, receivedAt: 1010, x: 1,
        }), { receivedAt: 1010 });

        const stats = interpolator.getStats('remote');
        const rendered = interpolator.getInterpolatedState('remote', 1020);

        expect(stats.snapshots).toBe(1);
        expect(stats.droppedSnapshots).toBe(1);
        expect(stats.bufferSize).toBe(1);
        expect(rendered.currentPiece.x).toBe(2);
    });
});
