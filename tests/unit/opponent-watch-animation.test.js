/* eslint-disable import/first */
import {
    afterEach,
    describe,
    expect,
    it,
    vi,
} from 'vitest';

vi.mock('phaser', () => ({ default: {} }));
vi.mock('../../src/rendering/phaser/board-juice.js', () => ({
    BoardJuice: class BoardJuice {},
}));

import { OpponentWatchManager } from '../../src/ui/opponent-watch-manager.js';
import { OnlineMultiplayerMode } from '../../src/core/game-modes/OnlineMultiplayerMode.js';
import { emitMultiplayerEvent, MULTIPLAYER_EVENTS } from '../../src/events/multiplayer-events.js';

function makeWatcher() {
    return Object.assign(Object.create(OpponentWatchManager.prototype), {
        _colorCache: new Map(),
        _styleConfigCache: new Map(),
        _boardEffects: new Map(),
        allPlayers: [],
        styleManager: null,
        styleInitPending: false,
    });
}

function makeGrid(rows = 24, cols = 10) {
    return Array.from({ length: rows }, () => Array(cols).fill(0));
}

function makeCanvasContext() {
    return {
        canvas: {},
        save: vi.fn(),
        restore: vi.fn(),
        beginPath: vi.fn(),
        rect: vi.fn(),
        fill: vi.fn(),
        stroke: vi.fn(),
        moveTo: vi.fn(),
        lineTo: vi.fn(),
        arc: vi.fn(),
        fillRect: vi.fn(),
        createLinearGradient: vi.fn(() => ({ addColorStop: vi.fn() })),
        set fillStyle(value) { this._fillStyle = value; },
        get fillStyle() { return this._fillStyle; },
        set strokeStyle(value) { this._strokeStyle = value; },
        get strokeStyle() { return this._strokeStyle; },
        set lineWidth(value) { this._lineWidth = value; },
        get lineWidth() { return this._lineWidth; },
        set imageSmoothingEnabled(value) { this._imageSmoothingEnabled = value; },
        get imageSmoothingEnabled() { return this._imageSmoothingEnabled; },
    };
}

const registeredModes = [];

function makeOnlineMode() {
    const mode = Object.assign(Object.create(OnlineMultiplayerMode.prototype), {
        steamNetworking: { steamId: 'LOCAL' },
        deps: {
            settingsManager: { get: () => ({ comboPopupEffect: true }) },
            soundManager: {
                sfxPlayer: {
                    playDrop: vi.fn(),
                    playPerfectClear: vi.fn(),
                },
            },
        },
        cleanupHandlers: [],
        playerColors: new Map([['P2', '#22d3ee']]),
        opponentWatchManager: {
            triggerOpponentPieceLock: vi.fn(),
            triggerOpponentHardDrop: vi.fn(),
            triggerOpponentGarbage: vi.fn(),
            setOpponentDeadState: vi.fn(),
            triggerOpponentPerfectClear: vi.fn(),
            clearOpponentEffectStates: vi.fn(),
        },
        mainBoardScene: {
            sharedEffects: { playPerfectClear: vi.fn() },
        },
        _flashGarbageIndicator: vi.fn(),
        _handlePlayerDeath: vi.fn(),
        _showDeathAnimation: vi.fn(),
        _clearDeathState: vi.fn(),
        _playRoundStartStinger: vi.fn(),
        killFeed: null,
        roundNumber: 1,
    });
    registeredModes.push(mode);
    return mode;
}

afterEach(() => {
    while (registeredModes.length > 0) {
        const mode = registeredModes.pop();
        mode.cleanupHandlers?.forEach((cleanup) => cleanup());
    }
    vi.restoreAllMocks();
});

describe('opponent watcher animation quality', () => {
    it('sizes tiles and overlays from the field while spotlight and flexible layouts measure independently', () => {
        const watcher = makeWatcher();
        const ctx = makeCanvasContext();
        ctx.clearRect = vi.fn();
        const bounds = vi.fn(() => ({ width: 310, height: 620 }));
        ctx.canvas.getBoundingClientRect = bounds;
        const resize = vi.fn();
        watcher._boardEffects.set('P2', { baseCanvas: ctx.canvas, resize });
        const paint = () => watcher._renderMiniBoard(ctx, makeGrid());
        watcher._fieldLayout = { block: 17 };
        paint();
        paint();
        expect(resize).toHaveBeenCalledExactlyOnceWith(170, 340, 17);
        watcher._fieldLayout.block = 13;
        paint();
        expect(resize).toHaveBeenLastCalledWith(130, 260, 13);
        expect(bounds).not.toHaveBeenCalled();
        watcher.spotlightCtx = ctx;
        paint();
        expect(resize).toHaveBeenLastCalledWith(310, 620, 31);
        watcher.spotlightCtx = null;
        watcher._fieldLayout = null;
        bounds.mockReturnValue({ width: 120.2, height: 240.4 });
        paint();
        expect(resize).toHaveBeenLastCalledWith(120, 240, 12);
        expect(bounds).toHaveBeenCalledTimes(2);
    });

    it('quantizes the render dirty signature to whole cells (P0-7 §2.8)', () => {
        // The opponent piece is snapshot-INTERPOLATED. A tenths-precision signature changed
        // almost every frame, defeating the dirty-check and forcing a full-board repaint plus a
        // getBoundingClientRect forced-layout per watched opponent, per frame. Whole-cell
        // quantization is stable across sub-cell motion (the mini-board renders at cell
        // granularity, so sub-cell precision was never visible).
        const watcher = makeWatcher();

        const a = watcher._computePieceHash({
            type: 'T', x: 4, y: 5.1, rotation: 0,
        });
        const b = watcher._computePieceHash({
            type: 'T', x: 4, y: 5.2, rotation: 0,
        });
        const c = watcher._computePieceHash({
            type: 'T', x: 4.1, y: 5.2, rotation: 0,
        });

        // Sub-cell interpolation within the same cell → identical signature (no repaint).
        expect(a).toBe(b);
        expect(b).toBe(c);
        expect(b).toBe('T|4|5|0');

        // A genuine whole-cell move still changes it (real visual change → repaint).
        expect(watcher._computePieceHash({ type: 'T', x: 4, y: 6, rotation: 0 })).not.toBe(b);
    });

    it('projects ghost rows from the interpolated y\'s whole cell', () => {
        const watcher = makeWatcher();
        const ghostY = watcher._calculateGhostY({
            shape: [[1]],
            x: 4,
            y: 5.8,
        }, makeGrid());

        expect(ghostY).toBe(23);
    });

    it.each([
        { shape: [], y: 4 },
        { shape: [[0, 0]], y: 4 },
        { shape: [[1]], y: -1e20 },
    ])('bounds ghost probes for an invalid opponent piece %o', (piece) => {
        const watcher = makeWatcher();
        const canPlace = watcher._canPlacePiece.bind(watcher);
        const grid = makeGrid();
        let probes = 0;
        watcher._canPlacePiece = (...args) => {
            probes += 1;
            if (probes > grid.length * 2) throw new Error('Unbounded ghost search');
            return canPlace(...args);
        };
        expect(watcher._calculateGhostY({ ...piece, x: 3 }, grid)).toBe(piece.y);
    });

    it('lays a smooth shadow where an opponent piece will land, with no lines', () => {
        const watcher = makeWatcher();
        const ctx = makeCanvasContext();

        watcher._drawGhostPiece(ctx, {
            type: 'I',
            color: '#38bdf8',
            shape: [[1, 1, 1, 1]],
            x: 3,
            y: 7.4,
        }, 18, 8, new Map());

        // A flat I: the shadow is one row of four cells, then the spill under it. No strokes.
        expect(ctx.fillRect).toHaveBeenCalledTimes(2);
        expect(ctx.stroke).not.toHaveBeenCalled();
        const [x, y, w, h] = ctx.fillRect.mock.calls[0];
        expect([x, y, w, h]).toEqual([24, 112, 32, 8]);
    });

    it('positions opponent hard-drop bursts from the dropped piece payload', () => {
        const watcher = makeWatcher();
        const fx = {
            width: 80,
            height: 160,
            blockSize: 8,
            isFocused: false,
            spawnBurstParticles: vi.fn(),
            triggerPieceLockPulse: vi.fn(),
        };
        watcher._boardEffects = new Map([['P2', fx]]);

        watcher.triggerOpponentHardDrop('P2', {
            piece: { x: 3, shape: [[1, 1], [1, 1]] },
            endY: 18,
        }, '#fde68a');

        expect(fx.spawnBurstParticles).toHaveBeenCalledWith(32, 116, 12, 220, '#fde68a');
        expect(fx.triggerPieceLockPulse).toHaveBeenCalledWith('#fde68a');
    });

    it('pools the hard drop\'s light along the edge it struck', () => {
        const watcher = makeWatcher();
        const fx = {
            width: 80,
            height: 160,
            blockSize: 8,
            isFocused: false,
            spawnBurstParticles: vi.fn(),
            triggerLanding: vi.fn(),
        };
        watcher._boardEffects = new Map([['P2', fx]]);

        // An O at column 3 resting with its top row at 18: its bottom edge is row 20,
        // 16 visible rows down (4 hidden).
        watcher.triggerOpponentHardDrop('P2', {
            piece: { x: 3, shape: [[1, 1], [1, 1]] },
            endY: 18,
        }, '#fde68a');
        expect(fx.triggerLanding).toHaveBeenCalledWith(24, 128, 16, '#fde68a');

        // A T lying flat with an empty top row lands on its second row.
        fx.triggerLanding.mockClear();
        watcher.triggerOpponentHardDrop('P2', {
            piece: { x: 0, shape: [[0, 0, 0], [0, 1, 0], [1, 1, 1]] },
            endY: 21,
        }, '#fde68a');
        expect(fx.triggerLanding).toHaveBeenCalledWith(0, 160, 24, '#fde68a');
    });

    it('passes each wave\'s depth to the tile, and lands a clean canvas as the emptying wave goes', () => {
        const watcher = makeWatcher();
        const fx = {
            triggerLineClearFlash: vi.fn(),
            triggerLineClearImpact: vi.fn(),
            triggerPerfectClear: vi.fn(),
        };
        watcher._boardEffects = new Map([['P2', fx]]);

        watcher.triggerOpponentClear('P2', { rows: [22, 23], lineCount: 2, cascadeCount: 3 });
        expect(fx.triggerLineClearFlash).toHaveBeenCalledWith([22, 23], 2, '#ffffff', 3);
        expect(fx.triggerPerfectClear).not.toHaveBeenCalled();

        watcher.triggerOpponentClear('P2', {
            rows: [23], lineCount: 1, cascadeCount: 4, clean: true,
        });
        expect(fx.triggerPerfectClear).toHaveBeenCalledWith(0, '#ffffff', 200);
    });

    it('repaints when different hidden cells have the same count and index sum', () => {
        const watcher = makeWatcher();
        const grid = makeGrid();
        grid[21].fill({ type: 'I', id: 2 }, 0, 4);
        const player = { id: 'P2', grid, blind: { cells: [[210, 2], [213, 2]] } };
        Object.assign(watcher, {
            allPlayers: [player],
            watchedPlayers: ['P2'],
            playerBoards: new Map([['P2', { ctx: {} }]]),
            _opponentDirtyCheck: true,
            _renderSigs: new Map(),
            _renderMiniBoard: vi.fn(),
        });
        watcher._animate();
        player.blind.cells = [[211, 2], [212, 2]];
        watcher._animate();
        player.blind.cells = [[211, 1], [212, 1]];
        watcher._animate();
        expect(watcher._renderMiniBoard).toHaveBeenCalledTimes(2);
    });

    it('repaints each consecutive O lock once even if the new O has the same position', () => {
        const watcher = makeWatcher();
        const grid = makeGrid();
        const board = { ctx: {} };
        const piece = {
            type: 'O', x: 4, y: 2, rotation: 0,
        };
        const player = { id: 'P2', grid, currentPiece: piece };
        const pulse = vi.fn();
        Object.assign(watcher, {
            allPlayers: [player],
            watchedPlayers: ['P2'],
            playerBoards: new Map([['P2', board]]),
            _opponentDirtyCheck: true,
            _renderSigs: new Map(),
            _renderMiniBoard: vi.fn(),
        });
        watcher._boardEffects.set('P2', { triggerPieceLockPulse: pulse });
        const draw = () => {
            watcher._maybeTriggerSettledBoardPulse('P2', board, player);
            watcher._animate();
        };
        draw();
        // Seed 1630 starts OOOOOO. All four cells used to cancel in the XOR.
        for (let lock = 1; lock <= 5; lock++) {
            for (const y of [24 - lock * 2, 25 - lock * 2]) {
                grid[y][4] = { type: 'O', id: lock };
                grid[y][5] = { type: 'O', id: lock };
            }
            draw();
            draw();
            expect(watcher._renderMiniBoard).toHaveBeenCalledTimes(lock + 1);
            expect(pulse).toHaveBeenCalledTimes(lock);
        }
    });

    it('invalidates the board on changes in colour, piece grouping and cell type', () => {
        const watcher = makeWatcher();
        const grid = makeGrid();
        const cell = { type: 'GARBAGE', color: '#ff1744', id: 'a' };
        grid[23][2] = cell;
        grid[23][3] = { ...cell };
        const hash = () => watcher._computeBoardHash(grid);
        const distinct = new Set([hash()]);
        cell.color = '#2979ff';
        distinct.add(hash());
        cell.id = 'b';
        distinct.add(hash());
        cell.type = 'CLEAN_GARBAGE';
        distinct.add(hash());
        expect(distinct.size).toBe(4);
        expect(hash()).toBe(watcher._computeBoardHash(structuredClone(grid)));
    });

    it('pulses in player color when a streamed opponent grid settles (lock-sized delta)', () => {
        const watcher = makeWatcher();
        const fx = { triggerPieceLockPulse: vi.fn() };
        watcher._boardEffects = new Map([['P2', fx]]);
        watcher.allPlayers = [{ id: 'P2', color: '#fb7185' }];
        const board = {
            settledGridHash: watcher._computeBoardHash(makeGrid()),
            settledCellCount: watcher._countOccupiedCells(makeGrid()),
        };
        const nextGrid = makeGrid();
        // A T-piece locking lands 4 new cells.
        nextGrid[23][3] = { type: 'T', color: '#fb7185' };
        nextGrid[23][4] = { type: 'T', color: '#fb7185' };
        nextGrid[23][5] = { type: 'T', color: '#fb7185' };
        nextGrid[22][4] = { type: 'T', color: '#fb7185' };

        watcher._maybeTriggerSettledBoardPulse('P2', board, {
            grid: nextGrid,
            color: '#fb7185',
        });

        expect(fx.triggerPieceLockPulse).toHaveBeenCalledWith('#fb7185');
        expect(board.settledGridHash).toBe(watcher._computeBoardHash(nextGrid));
        expect(board.settledCellCount).toBe(4);
    });

    it('does NOT pulse on a garbage insert (large positive delta — has its own red flash)', () => {
        const watcher = makeWatcher();
        const fx = { triggerPieceLockPulse: vi.fn() };
        watcher._boardEffects = new Map([['P2', fx]]);
        watcher.allPlayers = [{ id: 'P2', color: '#fb7185' }];
        const board = {
            settledGridHash: watcher._computeBoardHash(makeGrid()),
            settledCellCount: 0,
        };
        // Garbage inserts whole rows at once (9 cells/row) — far more than a piece lock.
        const nextGrid = makeGrid();
        [23, 22].forEach((r) => { for (let c = 0; c < 10; c++) { if (c !== 7) nextGrid[r][c] = { type: 'GARBAGE', color: '#888' }; } });

        watcher._maybeTriggerSettledBoardPulse('P2', board, { grid: nextGrid, color: '#fb7185' });

        expect(fx.triggerPieceLockPulse).not.toHaveBeenCalled();
        // baseline still advances so a subsequent real lock is measured from here
        expect(board.settledGridHash).toBe(watcher._computeBoardHash(nextGrid));
    });

    it('does NOT pulse on a line clear (cells removed — has its own clear flash)', () => {
        const watcher = makeWatcher();
        const fx = { triggerPieceLockPulse: vi.fn() };
        watcher._boardEffects = new Map([['P2', fx]]);
        watcher.allPlayers = [{ id: 'P2', color: '#fb7185' }];
        const fullishGrid = makeGrid();
        for (let c = 0; c < 10; c++) { fullishGrid[23][c] = { type: 'I', color: '#38bdf8' }; }
        const board = {
            settledGridHash: watcher._computeBoardHash(fullishGrid),
            settledCellCount: watcher._countOccupiedCells(fullishGrid),
        };
        // After a clear the row is gone → fewer occupied cells.
        const clearedGrid = makeGrid();

        watcher._maybeTriggerSettledBoardPulse('P2', board, { grid: clearedGrid, color: '#fb7185' });

        expect(fx.triggerPieceLockPulse).not.toHaveBeenCalled();
    });

    it('drives the spectator spotlight pending-garbage bar from the watched player', () => {
        const watcher = makeWatcher();
        const mkEl = () => ({
            style: {},
            classList: {
                _s: new Set(),
                toggle(c, on) { if (on) this._s.add(c); else this._s.delete(c); },
                contains(c) { return this._s.has(c); },
            },
        });
        const meter = mkEl();
        const fill = mkEl();
        const segments = mkEl();
        watcher._spotlightGarbage = { garbageMeter: meter, garbageFill: fill, garbageSegments: segments };
        watcher._spotlightGarbageSig = null;
        // Segment rendering uses document.createElement (DOM); assert delegation, not the DOM nodes.
        watcher._renderGarbageSegments = vi.fn();
        const queue = {
            getTotalLines: () => 6,
            entries: new Array(6).fill(0).map(() => ({ type: 'line', color: '#f00' })),
        };
        const player = { id: 'P2', garbageQueue: queue };

        watcher._updateSpotlightGarbage(player);

        expect(fill.style.height).toBe('30%'); // 6 / 20 lines
        expect(meter.classList.contains('pending')).toBe(true);
        expect(meter.classList.contains('warning')).toBe(false); // < 8
        expect(watcher._renderGarbageSegments).toHaveBeenCalledWith(segments, queue, 6);

        // Same amount/queue → dedup (no per-frame rebuild).
        watcher._updateSpotlightGarbage(player);
        expect(watcher._renderGarbageSegments).toHaveBeenCalledTimes(1);
    });

    it('no-ops the spotlight garbage update when no meter is wired', () => {
        const watcher = makeWatcher();
        watcher._spotlightGarbage = null;
        expect(() => watcher._updateSpotlightGarbage({ id: 'P2', garbagePending: 4 })).not.toThrow();
    });
});

describe('online opponent effect routing', () => {
    it('routes remote lock/drop/garbage/death/perfect-clear events to opponent overlays', () => {
        const mode = makeOnlineMode();
        mode._registerEffectHandlers();

        emitMultiplayerEvent(MULTIPLAYER_EVENTS.PIECE_LOCK, { steamId: 'P2', piece: { type: 'T' } });
        emitMultiplayerEvent('game:hard_drop', { steamId: 'P2', dropData: { endY: 17 } });
        emitMultiplayerEvent(MULTIPLAYER_EVENTS.GARBAGE_INSERTED, { steamId: 'P2', isLocal: false });
        emitMultiplayerEvent(MULTIPLAYER_EVENTS.PLAYER_TOPPED_OUT, { steamId: 'P2', isLocal: false });
        emitMultiplayerEvent(MULTIPLAYER_EVENTS.PERFECT_CLEAR, { steamId: 'P2', depth: 4 });

        expect(mode.opponentWatchManager.triggerOpponentPieceLock).toHaveBeenCalledWith('P2', '#22d3ee');
        expect(mode.opponentWatchManager.triggerOpponentHardDrop).toHaveBeenCalledWith('P2', { endY: 17 }, '#22d3ee');
        expect(mode.opponentWatchManager.triggerOpponentGarbage).toHaveBeenCalledWith('P2', '#f87171');
        expect(mode.opponentWatchManager.setOpponentDeadState).toHaveBeenCalledWith('P2', true);
        expect(mode.opponentWatchManager.triggerOpponentPerfectClear).toHaveBeenCalledWith('P2', 4, '#ffffff');
    });

    it('counts an opponent\'s wave before its light, and carries the clean canvas', () => {
        const mode = makeOnlineMode();
        const calls = [];
        mode.opponentWatchManager.triggerOpponentCombo = vi.fn(() => calls.push('combo'));
        mode.opponentWatchManager.triggerOpponentClear = vi.fn(() => calls.push('clear'));
        mode._registerEffectHandlers();

        emitMultiplayerEvent(MULTIPLAYER_EVENTS.OPPONENT_CLEAR, {
            steamId: 'P2', rows: [23], linesCleared: 1, cascadeCount: 3, clean: true,
        });

        expect(calls).toEqual(['combo', 'clear']);
        expect(mode.opponentWatchManager.triggerOpponentCombo).toHaveBeenCalledWith('P2', 3, '#ffffff');
        expect(mode.opponentWatchManager.triggerOpponentClear).toHaveBeenCalledWith('P2', {
            rows: [23], lineCount: 1, color: '#ffffff', cascadeCount: 3, clean: true,
        });
    });

    it('keeps local perfect-clear effects on the main board path', () => {
        const mode = makeOnlineMode();
        mode._registerEffectHandlers();

        emitMultiplayerEvent(MULTIPLAYER_EVENTS.PERFECT_CLEAR, {
            steamId: 'LOCAL',
            depth: 3,
            perfectClearBonus: 3750,
        });

        expect(mode.deps.soundManager.sfxPlayer.playPerfectClear).toHaveBeenCalled();
        expect(mode.mainBoardScene.sharedEffects.playPerfectClear).toHaveBeenCalledWith(3);
        expect(mode.opponentWatchManager.triggerOpponentPerfectClear).not.toHaveBeenCalled();
    });
});
