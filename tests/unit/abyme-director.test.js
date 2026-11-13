import {
    describe, expect, it, vi,
} from 'vitest';
import { AbymeDirector, MODEL_ROWS, QUEUE_LIMIT } from '../../src/themes/abyme/abyme-director.js';
import { PIECE_CODE, lockedCells } from '../../src/themes/abyme/abyme-core.js';

/** A world double that records every call, in order. */
function makeWorld() {
    const calls = [];
    const record = (name) => vi.fn((...args) => { calls.push([name, ...args]); });
    return {
        calls,
        names: () => calls.map(([name]) => name),
        lock: record('lock'),
        clear: record('clear'),
        plunge: record('plunge'),
        combo: record('combo'),
        perfect: record('perfect'),
        setLevel: record('setLevel'),
        pulse: record('pulse'),
    };
}

const T_FLAT = [[0, 1, 0], [1, 1, 1]];
/** A T piece whose bottom row lands on the floor (absolute row 23). */
const tLock = (x = 3, y = 22, extra = {}) => ({
    piece: {
        type: 'T', shapeKey: 'T', shape: T_FLAT, x, y, color: '#3ACBA9',
    },
    ...extra,
});
const iLock = (x = 0, y = 23, extra = {}) => ({
    piece: {
        type: 'I', shape: [[1, 1, 1, 1]], x, y,
    },
    ...extra,
});

describe('Abyme director: staging and delivery order', () => {
    it('stages a hard-dropped lock and its clear, and delivers them in event order on flush', () => {
        const director = new AbymeDirector();
        const world = makeWorld();
        director.onHardDrop({ distance: 9, piece: { type: 'T' } });
        director.onPieceLock(tLock());
        director.onLevelUp({ level: 2 });
        director.onLineClear({ lineCount: 1, clearedRows: [23], cascadeCount: 1 });
        director.onTSpin({ lineCount: 1 });
        director.onBackToBack({ active: true });
        // Nothing reaches the world from a bus handler.
        expect(world.calls).toEqual([]);
        director.flush(world);
        expect(world.names()).toEqual(['lock', 'setLevel', 'clear', 'combo']);
        const [, cells, code, options] = world.calls[0];
        expect(cells).toEqual(lockedCells(tLock().piece));
        expect(code).toBe(PIECE_CODE.T);
        expect(options).toEqual({ drop: 9, quiet: false });
        expect(world.calls[1]).toEqual(['setLevel', 2, { silent: false }]);
        expect(world.calls[2]).toEqual(['clear', [23], {
            lines: 1, tspin: true, b2b: true, cascade: 1,
        }]);
        expect(world.calls[3]).toEqual(['combo', 1]);
        // Delivered once: the next frame is quiet.
        director.flush(world);
        expect(world.calls).toHaveLength(4);
    });

    it('keeps a hard drop for its own lock only', () => {
        const director = new AbymeDirector();
        const world = makeWorld();
        director.onHardDrop({ distance: 14 });
        director.onPieceLock(tLock());
        director.onPieceLock(tLock(6, 20));
        director.flush(world);
        const drops = world.calls.filter(([name]) => name === 'lock').map(([, , , options]) => options.drop);
        expect(drops).toEqual([14, 0]);
    });

    it('plunges one whole scale on four lines, after the clear', () => {
        const director = new AbymeDirector();
        const world = makeWorld();
        director.onPieceLock(iLock(0, 20));
        director.onLineClear({ lineCount: 4, clearedRows: [20, 21, 22, 23], cascadeCount: 1 });
        director.flush(world);
        expect(world.names()).toEqual(['lock', 'clear', 'plunge', 'combo']);
        expect(world.calls[2]).toEqual(['plunge', 1]);
        expect(world.calls[1][1]).toEqual([20, 21, 22, 23]);
    });

    it('delivers a perfect clear on its own later frame', () => {
        const director = new AbymeDirector();
        const world = makeWorld();
        director.onPieceLock(iLock());
        director.onLineClear({ lineCount: 1, clearedRows: [23] });
        director.flush(world);
        world.calls.length = 0;
        director.onPerfectClear({ depth: 1, perfectClearBonus: 800 });
        director.flush(world);
        expect(world.names()).toEqual(['perfect']);
    });

    it('carves two locks of one frame and their clears in the order they happened', () => {
        const director = new AbymeDirector();
        const world = makeWorld();
        director.onPieceLock(iLock(0, 23));
        director.onLineClear({ lineCount: 1, clearedRows: [23] });
        director.onPieceLock(iLock(4, 23));
        director.flush(world);
        expect(world.names()).toEqual(['lock', 'clear', 'lock', 'combo']);
    });
});

describe('Abyme director: cascades, T-spins and back-to-backs', () => {
    it('folds a cascade wave\'s COMBO depth into that wave\'s clear', () => {
        const director = new AbymeDirector();
        const world = makeWorld();
        director.onPieceLock(tLock());
        director.onLineClear({ lineCount: 1, clearedRows: [23], cascadeCount: 1 });
        director.flush(world);
        world.calls.length = 0;
        // A later frame: the second wave, its depth first (local multiplayer sends no cascadeCount).
        director.onCascade({ comboCount: 2, player: 1 });
        director.onLineClear({ lineCount: 2, clearedRows: [22, 23], player: 1 });
        director.flush(world);
        const clear = world.calls.find(([name]) => name === 'clear');
        expect(clear[2]).toMatchObject({ lines: 2, cascade: 2 });
    });

    it('never carries a held depth into a later frame', () => {
        const director = new AbymeDirector();
        const world = makeWorld();
        director.onCascade({ comboCount: 5 });
        director.flush(world);
        director.onPieceLock(tLock());
        director.onLineClear({ lineCount: 1, clearedRows: [23] });
        director.flush(world);
        expect(world.calls.find(([name]) => name === 'clear')[2].cascade).toBe(1);
    });

    it('ignores B2B active:false and T-spins with no clear to crown', () => {
        const director = new AbymeDirector();
        const world = makeWorld();
        director.onTSpin({ lineCount: 0 });
        director.onPieceLock(tLock());
        director.onLineClear({ lineCount: 1, clearedRows: [23] });
        director.onBackToBack({ active: false });
        director.flush(world);
        expect(world.calls.find(([name]) => name === 'clear')[2]).toMatchObject({ tspin: false, b2b: false });
    });
});

describe('Abyme director: the true combo', () => {
    it('reports the chain as it climbs and its break on the breaking lock itself', () => {
        const director = new AbymeDirector();
        const world = makeWorld();
        const combos = () => world.calls.filter(([name]) => name === 'combo').map(([, n]) => n);
        for (let i = 0; i < 3; i += 1) {
            director.onPieceLock(iLock());
            director.onLineClear({ lineCount: 1, clearedRows: [23] });
            director.flush(world);
        }
        expect(combos()).toEqual([1, 2, 3]);
        // A lock with no clear in its own tick broke the chain: the world hears it now.
        director.onPieceLock(tLock());
        director.flush(world);
        expect(combos()).toEqual([1, 2, 3, 0]);
        // The next lock does not report the break twice.
        director.onPieceLock(tLock());
        director.flush(world);
        expect(combos()).toEqual([1, 2, 3, 0]);
    });

    it('reports 0 then 1 when a chain breaks and a new one starts in one frame', () => {
        const director = new AbymeDirector();
        const world = makeWorld();
        director.onPieceLock(iLock());
        director.onLineClear({ lineCount: 1, clearedRows: [23] });
        director.flush(world);
        director.onPieceLock(tLock()); // clears nothing
        director.onPieceLock(iLock()); // clears again
        director.onLineClear({ lineCount: 1, clearedRows: [23] });
        director.flush(world);
        expect(world.calls.filter(([name]) => name === 'combo').map(([, n]) => n)).toEqual([1, 0, 1]);
    });

    it('burns at the hottest chain among the local-multiplayer boards', () => {
        const director = new AbymeDirector();
        const world = makeWorld();
        for (let i = 0; i < 2; i += 1) {
            director.onPieceLock(iLock(0, 23, { player: 2 }));
            director.onLineClear({ lineCount: 1, clearedRows: [23], player: 2 });
            director.flush(world);
        }
        director.onPieceLock(iLock(0, 23, { player: 1 }));
        director.onLineClear({ lineCount: 1, clearedRows: [23], player: 1 });
        director.flush(world);
        expect(world.calls.filter(([name]) => name === 'combo').map(([, n]) => n)).toEqual([1, 2]);
    });

    it('calm() drops what is staged and every chain; the world hears 0 on the next flush', () => {
        const director = new AbymeDirector();
        const world = makeWorld();
        director.onPieceLock(iLock());
        director.onLineClear({ lineCount: 1, clearedRows: [23] });
        director.flush(world);
        director.onPieceLock(iLock());
        director.onLineClear({ lineCount: 4, clearedRows: [20, 21, 22, 23] });
        director.calm();
        world.calls.length = 0;
        director.flush(world);
        expect(world.calls).toEqual([['combo', 0]]);
    });
});

describe('Abyme director: boards the model cannot carve', () => {
    it('makes an Infinity run light-only: no lock is carved and clears remove no rows', () => {
        const director = new AbymeDirector();
        const world = makeWorld();
        director.onHardDrop({ distance: 6, source: 'infinity' });
        director.onPieceLock({ ...tLock(3, 412), viewportOrigin: { x: 0.4, y: 0.7 } });
        director.onLineClear({
            lineCount: 4, clearedRows: [410, 411, 412, 413], viewportOrigin: { x: 0.5, y: 0.7 },
        });
        director.flush(world);
        expect(director.mapped).toBe(false);
        expect(world.names()).toEqual(['clear', 'plunge', 'combo']);
        expect(world.calls[0][1]).toEqual([]);
        // It stays light-only for the run, even for a lock that would fit the well.
        director.onPieceLock(tLock());
        director.flush(world);
        expect(world.names()).not.toContain('lock');
        // A new run maps again.
        director.reset();
        director.onPieceLock(tLock());
        director.flush(world);
        expect(world.names()).toContain('lock');
    });

    it('turns light-only when an Odyssey well is taller than the model', () => {
        const director = new AbymeDirector();
        const world = makeWorld();
        director.onPieceLock(tLock(3, MODEL_ROWS + 4, { source: 'odyssey', levelId: 54 }));
        director.onLineClear({ lineCount: 1, clearedRows: [MODEL_ROWS + 5], source: 'odyssey' });
        director.flush(world);
        expect(world.names()).toEqual(['clear', 'combo']);
        expect(world.calls[0][1]).toEqual([]);
    });

    it('carves only the first local-multiplayer board; the others\' clears are light', () => {
        const director = new AbymeDirector();
        const world = makeWorld();
        director.onPieceLock(iLock(0, 23, { player: 3 }));
        director.onPieceLock(iLock(0, 23, { player: 1 }));
        director.onLineClear({ lineCount: 1, clearedRows: [23], player: 1 });
        director.onLineClear({ lineCount: 1, clearedRows: [23], player: 3 });
        director.flush(world);
        expect(director.owner).toBe(3);
        expect(world.names()).toEqual(['lock', 'clear', 'clear', 'combo']);
        expect(world.calls[1][1]).toEqual([]);
        expect(world.calls[2][1]).toEqual([23]);
    });

    it('treats Odyssey\'s synthetic clears as light, never as a wave or a link', () => {
        const director = new AbymeDirector();
        const world = makeWorld();
        // The victory lap: its COMBO first, then a four-line clear naming its own combo.
        director.onCascade({ comboCount: 10 });
        director.onLineClear({ lineCount: 4, comboCount: 10 });
        // The goal flourish: a clear with empty rows, then its COMBO.
        director.onLineClear({
            lineCount: 4, clearedRows: [], comboCount: 6, source: 'odyssey-goal', levelId: 7,
        });
        director.onCascade({ comboCount: 6, source: 'odyssey-goal', levelId: 7 });
        director.flush(world);
        expect(world.names()).toEqual(['clear', 'plunge', 'clear', 'plunge']);
        expect(world.calls[0][1]).toEqual([]);
        expect(world.calls[0][2]).toMatchObject({ lines: 4, cascade: 1 });
        // No chain was started by them, and no depth was held for a later clear.
        director.onPieceLock(tLock());
        director.onLineClear({ lineCount: 1, clearedRows: [23] });
        director.flush(world);
        expect(world.calls.find(([name], i) => name === 'clear' && i > 3)[2].cascade).toBe(1);
        expect(world.calls.filter(([name]) => name === 'combo').map(([, n]) => n)).toEqual([1]);
    });
});

describe('Abyme director: meditation, levels and settings', () => {
    it('turns a meditation tap into a pulse at its screen point, with no chain', () => {
        const director = new AbymeDirector();
        const world = makeWorld();
        director.setViewport(1600, 800);
        director.onLineClear({
            lineCount: 2, comboCount: 3, source: 'serenity-interaction', position: { x: 400, y: 600 },
        });
        director.onCascade({ comboCount: 3, source: 'serenity-interaction', position: { x: 400, y: 600 } });
        director.flush(world);
        expect(world.calls).toEqual([['pulse', 0.25, 0.75, 2]]);
    });

    it('centres a tap when the viewport is unknown', () => {
        const director = new AbymeDirector();
        const world = makeWorld();
        director.onLineClear({ lineCount: 1, source: 'serenity-interaction', position: { x: 10, y: 10 } });
        director.flush(world);
        expect(world.calls).toEqual([['pulse', 0.5, 0.5, 1]]);
    });

    it('moves the mood quietly when reactions are off, and keeps the level for a malformed payload', () => {
        const director = new AbymeDirector();
        const world = makeWorld();
        director.onLevelUp({ level: 4 }, true);
        director.onLevelUp({});
        director.flush(world);
        expect(world.calls).toEqual([['setLevel', 4, { silent: true }], ['setLevel', 5, { silent: false }]]);
        expect(director.level).toBe(5);
    });

    it('carves a lock quietly when lock reactions are off (the board stays true)', () => {
        const director = new AbymeDirector();
        const world = makeWorld();
        director.onHardDrop({ distance: 12 });
        director.onPieceLock(tLock(), false);
        director.flush(world);
        expect(world.calls[0][3]).toEqual({ drop: 0, quiet: true });
    });
});

describe('Abyme director: robustness', () => {
    it('never throws on malformed payloads', () => {
        const director = new AbymeDirector();
        const world = makeWorld();
        const junk = [undefined, null, 0, 'x', [], {}, { piece: null }, { piece: { shape: 'no', x: 'a' } },
            { piece: { shape: [[1, 1]], x: NaN, y: 3 } }, { lineCount: 'four', clearedRows: 'rows' },
            { clearedRows: [NaN, Infinity, -2], lineCount: 99 }, { comboCount: -3 }, { level: 'high' },
            { distance: -10 }, { player: 'two' }, { player: 9 }, { position: { x: 'a' } }];
        expect(() => {
            for (const payload of junk) {
                director.onHardDrop(payload);
                director.onPieceLock(payload);
                director.onLineClear(payload);
                director.onCascade(payload);
                director.onTSpin(payload);
                director.onBackToBack(payload);
                director.onPerfectClear(payload);
                director.onLevelUp(payload);
            }
            director.flush(world);
        }).not.toThrow();
        for (const [name, ...args] of world.calls) {
            if (name === 'clear') {
                expect(args[1].lines).toBeGreaterThanOrEqual(1);
                expect(args[1].lines).toBeLessThanOrEqual(4);
            }
            if (name === 'setLevel') expect(Number.isFinite(args[0])).toBe(true);
        }
    });

    it('is not wedged by a world call that throws: staged events are delivered once', () => {
        const director = new AbymeDirector();
        const world = makeWorld();
        world.lock.mockImplementation(() => { throw new Error('boom'); });
        director.onPieceLock(tLock());
        director.onLineClear({ lineCount: 1, clearedRows: [23] });
        expect(() => director.flush(world)).toThrow('boom');
        world.lock.mockClear();
        director.flush(world);
        expect(world.lock).not.toHaveBeenCalled();
        expect(director.getDiagnostics().staged).toBe(0);
    });

    it('drops and counts events past the frame\'s queue', () => {
        const director = new AbymeDirector();
        const world = makeWorld();
        for (let i = 0; i < QUEUE_LIMIT + 5; i += 1) director.onPerfectClear({});
        expect(director.droppedEvents).toBe(5);
        director.flush(world);
        expect(world.perfect).toHaveBeenCalledTimes(QUEUE_LIMIT);
    });

    it('flushes into no world without throwing and forgets what was staged', () => {
        const director = new AbymeDirector();
        director.onPieceLock(tLock());
        expect(() => director.flush(null)).not.toThrow();
        expect(director.getDiagnostics().staged).toBe(0);
    });
});
