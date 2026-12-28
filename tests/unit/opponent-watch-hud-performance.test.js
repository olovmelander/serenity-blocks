import {
    afterEach, describe, expect, it, vi,
} from 'vitest';
import { OpponentWatchManager } from '../../src/ui/opponent-watch-manager.js';
import { CanvasBoardEffects } from '../../src/ui/effects/canvas-board-effects.js';

afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
});

function counters() {
    return { selectors: 0, styles: 0, texts: 0, clears: 0, creates: 0, classes: 0, reads: 0 };
}

function node(counts) {
    const values = {};
    const classes = new Set();
    const children = [];
    return {
        children,
        isConnected: true,
        style: new Proxy({
            setProperty(key, value) { counts.styles++; values[key] = value; },
        }, {
            get(target, key) { return key === 'setProperty' ? target[key] : values[key]; },
            set(target, key, value) { counts.styles++; values[key] = value; return true; },
        }),
        classList: {
            contains(key) { return classes.has(key); },
            add(key) { counts.classes++; classes.add(key); },
            remove(key) { counts.classes++; classes.delete(key); },
            toggle(key, enabled) {
                counts.classes++;
                if (enabled) classes.add(key); else classes.delete(key);
            },
        },
        get textContent() { return values.text; },
        set textContent(value) { counts.texts++; values.text = value; },
        get innerHTML() { return ''; },
        set innerHTML(value) { counts.clears++; children.length = 0; },
        appendChild(child) { children.push(child); return child; },
    };
}

function makeBoard(counts) {
    const element = node(counts);
    const nodes = {
        '.opponent-frags': node(counts),
        'canvas.opponent-grid': node(counts),
        '.opponent-next-piece.highlight': node(counts),
        '.opponent-garbage-meter': node(counts),
        '.opponent-garbage-fill': node(counts),
        '.opponent-garbage-segments': node(counts),
        '.opponent-grid-frame': node(counts),
    };
    const ctx = {};
    nodes['canvas.opponent-grid'].getContext = () => ctx;
    element.querySelector = (selector) => { counts.selectors++; return nodes[selector] || null; };
    element.querySelectorAll = () => [];
    element.contains = (child) => Object.values(nodes).includes(child);
    return {
        nodes,
        playerKey: 'P2',
        element,
        canvas: nodes['canvas.opponent-grid'],
        ctx,
        frame: nodes['.opponent-grid-frame'],
        garbageMeter: nodes['.opponent-garbage-meter'],
        garbageFill: nodes['.opponent-garbage-fill'],
        garbageSegments: nodes['.opponent-garbage-segments'],
    };
}

function makeWatcher(board = null) {
    return Object.assign(Object.create(OpponentWatchManager.prototype), {
        allPlayers: [{ id: 'P2' }],
        watchedPlayers: [],
        playerBoards: new Map(board ? [['P2', board]] : []),
        _boardEffects: new Map(),
        _renderSigs: new Map(),
        _lastNextPieces: new Map(),
        autoWatchEnabled: false,
        _maybeTriggerSettledBoardPulse: vi.fn(),
        setOpponentDeadState: vi.fn(),
        _showOpponentWaitingOverlay: vi.fn(),
        _clearOpponentWaitingOverlay: vi.fn(),
        _showOpponentDeathAnimation: vi.fn(),
        _ensureOpponentDeathOverlay: vi.fn(),
        _clearOpponentDeathState: vi.fn(),
        _showDisconnectOverlay: vi.fn(),
        _hideDisconnectOverlay: vi.fn(),
        _updateSelectionList: vi.fn(),
        _renderMiniBoard: vi.fn(),
        _renderNextQueue: vi.fn(),
        _highlightSpotlightBoard: vi.fn(),
    });
}

function installDocument(counts) {
    vi.stubGlobal('document', {
        createElement() { counts.creates++; return node(counts); },
        getElementById() { return null; },
    });
}

function queue(entries) {
    return {
        entries,
        getTotalLines() { return this.entries.filter((entry) => entry.type === 'line').length; },
    };
}

function snapshot(overrides = {}) {
    return { id: 'P2', isAlive: true, frags: 0, color: '#22d3ee', ...overrides };
}

describe('opponent auto-watch selection', () => {
    function limitedField() {
        const watcher = Object.assign(makeWatcher(), {
            autoWatchEnabled: true,
            maxVisible: 2,
            updateDisplay: vi.fn(),
            updateWatchingCount: vi.fn(),
            _updateAutoWatchUI: vi.fn(),
        });
        watcher.setLocalPlayer('me');
        watcher.setPlayers([
            { id: 'me' }, { id: 'B', isAlive: true }, { id: 'A', isAlive: false },
            { steamId: 3, isAlive: false },
        ]);
        expect(watcher.watchedPlayers).toEqual(['B', 'A']);
        return watcher;
    }

    it('replaces an eliminated tile on respawn even after a partial stats update', () => {
        const watcher = limitedField();
        watcher.updateFromState([{ steamId: 3, frags: 1 }]);
        expect(watcher.watchedPlayers).toEqual(['B', 'A']);
        watcher.updateFromState([{ id: '3', isAlive: true }]);
        expect(watcher.watchedPlayers).toEqual(['B', '3']);
    });

    it('skips reselection for unchanged seats, regardless of packet order or completeness', () => {
        const watcher = limitedField();
        const select = vi.spyOn(watcher, 'autoSelectOpponents');
        watcher.updateFromState([{ id: 'A', frags: 3 }, { id: 'me' }]);
        watcher.updateFromState([{ id: '3', isAlive: true }, { id: 3, isAlive: false }]);
        watcher.updateFromState([{ id: 'B' }, { id: 'A' }, { id: '3' }]);
        watcher.updateFromState([{ id: 'departed', isAlive: false }]);
        expect(select).not.toHaveBeenCalled();
    });

    it('detects in-place liveness changes and respects manual selection until re-enabled', () => {
        const watcher = limitedField();
        const sameSeat = watcher.allPlayers[2];
        sameSeat.isAlive = true;
        watcher.updateFromState([sameSeat]);
        expect(watcher.watchedPlayers).toEqual(['B', '3']);
        watcher.setAutoWatchEnabled(false);
        watcher.updateFromState([{ id: 3, isAlive: false }, { id: 'A', isAlive: true }]);
        expect(watcher.watchedPlayers).toEqual(['B', '3']);
        watcher.setAutoWatchEnabled(true);
        expect(watcher.watchedPlayers).toEqual(['B', 'A']);
    });
});

describe('opponent HUD changed-value presentation', () => {
    function livePreview() {
        const counts = counters();
        installDocument(counts);
        const board = makeBoard(counts);
        board.nextCtxs = [{}];
        const watcher = makeWatcher(board);
        watcher.watchedPlayers = ['P2'];
        watcher.animationFrameId = 0;
        return watcher;
    }

    it('paints only the latest queue per frame, even before the first grid arrives', () => {
        const watcher = livePreview();
        watcher.updateFromState([snapshot({ nextPieces: ['T', 'I'] })]);
        watcher.updateFromState([snapshot({ nextPieces: ['J'] })]);
        watcher.updateFromState([snapshot({ frags: 1 })]);
        expect(watcher._renderNextQueue).not.toHaveBeenCalled();
        watcher._animate();
        watcher._animate();
        expect(watcher._renderNextQueue).toHaveBeenCalledExactlyOnceWith([{}], ['J']);
        watcher.updateFromState([snapshot({ nextPieces: ['L'] })]);
        watcher.updateFromState([snapshot({ nextPieces: ['J'] })]);
        watcher._animate();
        expect(watcher._renderNextQueue).toHaveBeenCalledOnce();
        watcher.updateFromState([snapshot({ nextPieces: [] })]);
        watcher._animate();
        expect(watcher._renderNextQueue).toHaveBeenLastCalledWith([{}], []);
    });

    it('does not copy identical preview slots each frame and spots in-place changes', () => {
        const watcher = livePreview();
        const nextPieces = ['T', 'L', 'O', 'Z'];
        const copy = vi.spyOn(nextPieces, 'slice');
        const paint = () => {
            watcher.updateFromState([snapshot({ nextPieces })]);
            watcher._animate();
        };
        paint();
        copy.mockClear();
        for (let frame = 0; frame < 60; frame++) paint();
        nextPieces[3] = 'J';
        paint();
        expect(watcher._renderNextQueue).toHaveBeenCalledOnce();
        expect(copy).not.toHaveBeenCalled();
        nextPieces[2] = 'I';
        paint();
        expect(watcher._renderNextQueue).toHaveBeenCalledTimes(2);
        nextPieces.length = 1;
        paint();
        expect(watcher._renderNextQueue).toHaveBeenCalledTimes(3);
    });

    it('does not replay a pending preview over a newer synchronous paint after stopping', () => {
        vi.stubGlobal('cancelAnimationFrame', vi.fn());
        const watcher = livePreview();
        watcher.updateFromState([snapshot({ nextPieces: ['I'] })]);
        watcher.stopAnimationLoop();
        watcher.updateFromState([snapshot({ nextPieces: ['T'] })]);
        expect(watcher._renderNextQueue).toHaveBeenCalledExactlyOnceWith([{}], ['T']);
        watcher.animationFrameId = 1;
        watcher._animate();
        expect(watcher._renderNextQueue).toHaveBeenCalledOnce();
    });

    it('retries a failed preview paint on the next frame without another packet', () => {
        const watcher = livePreview();
        watcher._renderNextQueue.mockImplementationOnce(() => { throw new Error('paint'); });
        watcher.updateFromState([snapshot({ nextPieces: ['O'] })]);
        expect(() => watcher._animate()).toThrow('paint');
        watcher._animate();
        watcher._animate();
        expect(watcher._renderNextQueue).toHaveBeenCalledTimes(2);
        expect(watcher._renderNextQueue).toHaveBeenLastCalledWith([{}], ['O']);
    });

    it('clears healthy preview slots even when an earlier canvas has no 2D context', () => {
        const watcher = livePreview();
        const ctx = {
            canvas: {
                width: 28, height: 28, getBoundingClientRect: () => ({ width: 28, height: 28 }),
            },
            clearRect: vi.fn(),
        };
        OpponentWatchManager.prototype._renderNextQueue.call(watcher, [null, ctx], ['T']);
        expect(ctx.clearRect).toHaveBeenCalledWith(0, 0, 28, 28);
    });

    it('recovers the initial grid and preview after restore without another snapshot', () => {
        const watcher = livePreview();
        const board = watcher.playerBoards.get('P2');
        const preview = node(counters());
        const previewCtx = { canvas: preview };
        board.nodes.preview = preview;
        preview.getContext = vi.fn(() => previewCtx);
        board.element.querySelectorAll = () => [preview];
        board.nextCtxs = [null];
        board.ctx = null;
        const gridCtx = { canvas: board.canvas };
        board.canvas.getContext = vi.fn(() => gridCtx);
        const state = snapshot({ nextPieces: ['J'], grid: Array.from({ length: 24 }, () => Array(10).fill(null)) });
        watcher.updateFromState([state]);
        watcher._invalidateBoardPaint();
        watcher._animate();
        expect(watcher._renderNextQueue).toHaveBeenLastCalledWith([previewCtx], ['J']);
        expect(watcher._renderMiniBoard.mock.calls.at(-1)[0]).toBe(gridCtx);
        watcher.updateFromState([state]);
        watcher._animate();
        expect(board.canvas.getContext).toHaveBeenCalledOnce();
        expect(preview.getContext).toHaveBeenCalledOnce();
    });

    it('bounds retries for persistent failures and retries without a restore event', () => {
        vi.useFakeTimers();
        try {
            const watcher = livePreview();
            const board = watcher.playerBoards.get('P2');
            board.ctx = null;
            // The HUD may also be rebuilding. A new packet must not push
            // the next retry into the future indefinitely.
            delete board.nodes['.opponent-frags'];
            const gridCtx = { canvas: board.canvas };
            board.canvas.getContext = vi.fn().mockReturnValueOnce(null).mockReturnValue(gridCtx);
            const state = snapshot({ grid: Array.from({ length: 24 }, () => Array(10).fill(null)) });
            watcher.updateFromState([state]);
            for (let i = 0; i < 10; i++) {
                vi.advanceTimersByTime(100);
                watcher.updateFromState([state]);
            }
            for (let i = 0; i < 120; i++) watcher._animate();
            expect(board.canvas.getContext).toHaveBeenCalledOnce();
            vi.advanceTimersByTime(1000);
            watcher._animate();
            expect(watcher._renderMiniBoard.mock.calls.at(-1)[0]).toBe(gridCtx);
            expect(board.canvas.getContext).toHaveBeenCalledTimes(2);
        } finally {
            vi.useRealTimers();
        }
    });

    it.each(['palette', 'resize'])('refreshes idle tiles, preview and spotlight once on %s', (change) => {
        const counts = counters();
        installDocument(counts);
        const grid = node(counts);
        grid.classList.add('watch-grid');
        const board = makeBoard(counts);
        board.nextCtxs = [{}];
        board.frame.querySelector = () => null;
        vi.spyOn(OpponentWatchManager.prototype, 'startAnimationLoop').mockImplementation(() => {});
        vi.spyOn(OpponentWatchManager.prototype, 'setupEventListeners').mockImplementation(() => {});
        const watcher = new OpponentWatchManager(grid);
        const state = snapshot({ grid: Array.from({ length: 24 }, () => Array(10).fill(null)), nextPieces: ['T'] });
        watcher.allPlayers = [{ ...state }];
        watcher.watchedPlayers = ['P2'];
        watcher.autoWatchEnabled = false;
        watcher.playerBoards.set('P2', board);
        watcher.spotlightCtx = { spotlight: true };
        watcher.spotlightPlayerId = 'P2';
        watcher._renderMiniBoard = vi.fn();
        watcher._renderNextQueue = vi.fn();
        watcher._highlightSpotlightBoard = vi.fn();
        try {
            watcher.updateFromState([state]);
            watcher._animate();
            expect(watcher._renderMiniBoard).toHaveBeenCalledTimes(2);
            expect(watcher._renderNextQueue).toHaveBeenCalledOnce();
            watcher._renderMiniBoard.mockClear();
            watcher._renderNextQueue.mockClear();

            if (change === 'palette') watcher._onThemeOrSettingChange();
            else {
                watcher._fieldLayout = { block: 19 };
                watcher._handleResize();
            }
            watcher._animate(); // no new state since the change
            expect(watcher._renderMiniBoard.mock.calls.map(([ctx]) => ctx)).toEqual([board.ctx, watcher.spotlightCtx]);
            expect(watcher._renderNextQueue).toHaveBeenCalledOnce();
            watcher.updateFromState([state]);
            watcher._animate();
            expect(watcher._renderMiniBoard).toHaveBeenCalledTimes(2);
            expect(watcher._renderNextQueue).toHaveBeenCalledOnce();
        } finally {
            watcher.destroy();
        }
    });

    it.each([true, false])('keeps lock and blind feedback live with dirty checking %s', (dirty) => {
        const counts = counters();
        installDocument(counts);
        const board = makeBoard(counts);
        const watcher = makeWatcher(board);
        const grid = Array.from({ length: 24 }, () => Array(10).fill(0));
        const player = snapshot({ grid });
        watcher._opponentDirtyCheck = dirty;
        watcher.watchedPlayers = ['P2'];
        delete watcher._maybeTriggerSettledBoardPulse;
        const pulse = vi.spyOn(watcher, 'triggerOpponentPieceLock');
        const hashes = vi.spyOn(watcher, '_computeBoardHash');
        const countsOnly = vi.spyOn(watcher, '_countOccupiedCells');
        const frame = () => {
            watcher.updateFromState([player]);
            watcher._animate();
        };
        frame();
        expect(pulse).not.toHaveBeenCalled();
        // The host can edit its existing grid between paints.
        grid[23].fill({ type: 'I', id: 5 }, 0, 4);
        frame();
        expect(pulse).toHaveBeenCalledExactlyOnceWith('P2', player.color);
        player.blind = { cells: [[230, 3]] };
        frame();
        grid[23][1] = { ...grid[23][1], blind: 1 };
        frame();
        player.blind.cells[0][1]--;
        frame();
        expect(pulse).toHaveBeenCalledOnce();
        expect(watcher._renderMiniBoard).toHaveBeenCalledTimes(dirty ? 4 : 5);
        expect(hashes).toHaveBeenCalledTimes(5);
        expect(countsOnly).not.toHaveBeenCalled();
    });

    it('performs no selectors or DOM writes for unchanged snapshots after first presentation', () => {
        const counts = counters();
        installDocument(counts);
        const board = makeBoard(counts);
        const watcher = makeWatcher(board);
        const entries = [{ type: 'line', color: '#f00' }, { type: 'line', color: '#0f0' }];
        const state = snapshot({ garbageQueue: queue(entries) });
        watcher.updateFromState([state]);
        Object.assign(counts, counters());

        for (let i = 0; i < 60; i++) watcher.updateFromState([state]);

        expect(counts).toEqual(counters());
        expect(board.garbageSegments.children.map((child) => child.style.background)).toEqual(['#f00', '#0f0']);
    });

    it('updates changed frags and player colours without rebuilding unchanged garbage', () => {
        const counts = counters();
        installDocument(counts);
        const board = makeBoard(counts);
        const watcher = makeWatcher(board);
        watcher.updateFromState([snapshot()]);
        Object.assign(counts, counters());

        watcher.updateFromState([snapshot({ frags: 2, color: '#fb7185' })]);

        expect(board.nodes['.opponent-frags'].textContent).toBe('2 frags');
        // The colour is two variables on the station: the stylesheet draws the plate's edge
        // and the next tile from the colour, the walls from its wall (keystone-online.css).
        expect(board.element.style['--player-primary']).toBe('#fb7185');
        expect(board.element.style['--player-wall']).toBe('#fc8997');
        expect(counts.texts).toBe(1);
        expect(counts.styles).toBe(2);
        expect(counts.clears).toBe(0);
        expect(counts.selectors).toBe(0);
        expect(counts.classes).toBe(0);
    });

    it('shares rendered garbage for equivalent newly allocated queues', () => {
        const counts = counters();
        installDocument(counts);
        const board = makeBoard(counts);
        const watcher = makeWatcher(board);
        const entries = [{ type: 'line', color: '#f00' }, { type: 'blind', color: '#fff' }];
        watcher.updateFromState([snapshot({ garbageQueue: queue(entries) })]);
        Object.assign(counts, counters());

        watcher.updateFromState([snapshot({ garbageQueue: queue(entries.map((entry) => ({ ...entry }))) })]);

        expect(counts).toEqual(counters());
    });

    it('rebuilds when line colour changes in place without changing queue identity or total', () => {
        const counts = counters();
        installDocument(counts);
        const board = makeBoard(counts);
        const watcher = makeWatcher(board);
        const garbageQueue = queue([{ type: 'line', color: '#f00' }]);
        const state = snapshot({ garbageQueue });
        watcher.updateFromState([state]);
        Object.assign(counts, counters());

        garbageQueue.entries[0].color = '#00f';
        watcher.updateFromState([state]);

        expect(counts.clears).toBe(1);
        expect(board.garbageSegments.children[0].style.background).toBe('#00f');
        expect(board.garbageFill.style.height).toBe('5%');
        expect(counts.classes).toBe(0);
    });

    it('shows the fallback for a non-string color even when it stringifies to the previous color', () => {
        const counts = counters();
        installDocument(counts);
        const board = makeBoard(counts);
        const watcher = makeWatcher(board);
        const garbageQueue = queue([{ type: 'line', color: '#f00' }]);
        const state = snapshot({ garbageQueue });
        watcher.updateFromState([state]);
        expect(board.garbageSegments.children[0].style.background).toBe('#f00');

        garbageQueue.entries[0].color = ['#f00'];
        watcher.updateFromState([state]);
        expect(board.garbageSegments.children[0].style.background).toBe('#808080');
        garbageQueue.entries[0].color = '#f00';
        watcher.updateFromState([state]);
        expect(board.garbageSegments.children[0].style.background).toBe('#f00');
    });

    it('clears and restores colors across a count-only update at the same total', () => {
        const counts = counters();
        installDocument(counts);
        const board = makeBoard(counts);
        const watcher = makeWatcher(board);
        const entries = [{ type: 'line', color: '#f00' }, { type: 'line', color: '#00f' }];
        const frame = snapshot({ garbageQueue: queue(entries) });
        const raw = snapshot({ garbagePending: 2 });
        watcher.updateFromState([frame]);
        Object.assign(counts, counters());
        watcher.updateFromState([raw]);
        expect(board.garbageSegments.children).toHaveLength(0);
        watcher.updateFromState([raw]);
        watcher.updateFromState([frame]);
        expect(board.garbageSegments.children.map((child) => child.style.background)).toEqual(['#f00', '#00f']);
        expect(counts.clears).toBe(2);
        expect(counts.classes).toBe(0);
    });

    it('rebuilds for equal-total line/blind type swaps and line order changes', () => {
        const counts = counters();
        installDocument(counts);
        const board = makeBoard(counts);
        const watcher = makeWatcher(board);
        const garbageQueue = queue([
            { type: 'line', color: '#f00' },
            { type: 'blind', color: '#0f0' },
            { type: 'line', color: '#00f' },
        ]);
        const state = snapshot({ garbageQueue });
        watcher.updateFromState([state]);
        Object.assign(counts, counters());

        garbageQueue.entries[0].type = 'blind';
        garbageQueue.entries[1].type = 'line';
        watcher.updateFromState([state]);
        expect(board.garbageSegments.children.map((child) => child.style.background)).toEqual(['#0f0', '#00f']);
        garbageQueue.entries.reverse();
        watcher.updateFromState([state]);
        expect(board.garbageSegments.children.map((child) => child.style.background)).toEqual(['#00f', '#0f0']);
        expect(counts.clears).toBe(2);
        expect(board.garbageFill.style.height).toBe('10%');
    });

    it('preserves overflow segment scaling, pending/warning thresholds and raw-amount fallback', () => {
        const counts = counters();
        installDocument(counts);
        const board = makeBoard(counts);
        const watcher = makeWatcher(board);
        const garbageQueue = queue(Array.from({ length: 24 }, () => ({ type: 'line' })));
        watcher.updateFromState([snapshot({ garbageQueue })]);

        expect(board.garbageFill.style.height).toBe('100%');
        expect(board.garbageSegments.children).toHaveLength(1);
        expect(board.garbageSegments.children[0].style.height).toBe('100%');
        expect(board.garbageSegments.children[0].style.background).toBe('#808080');
        expect(board.garbageMeter.classList.contains('warning')).toBe(true);

        watcher.updateFromState([snapshot({ garbagePending: 7 })]);
        expect(board.garbageFill.style.height).toBe('35%');
        expect(board.garbageSegments.children).toHaveLength(0);
        expect(board.garbageMeter.classList.contains('pending')).toBe(true);
        expect(board.garbageMeter.classList.contains('warning')).toBe(false);
        watcher.updateFromState([snapshot()]);
        expect(board.garbageMeter.classList.contains('pending')).toBe(false);
    });

    it('recaches replaced HUD nodes and repaints equivalent values on the new surfaces', () => {
        const counts = counters();
        installDocument(counts);
        const board = makeBoard(counts);
        const watcher = makeWatcher(board);
        const state = snapshot({ garbageQueue: queue([{ type: 'line', color: '#f00' }]) });
        watcher.updateFromState([state]);
        const oldCanvas = board.canvas;
        for (const selector of Object.keys(board.nodes)) board.nodes[selector] = node(counts);
        const newCtx = {};
        board.nodes['canvas.opponent-grid'].getContext = () => newCtx;
        watcher._renderSigs.set('P2', 'unchanged');

        watcher.updateFromState([state]);

        expect(board.canvas).not.toBe(oldCanvas);
        expect(board.ctx).toBe(newCtx);
        expect(watcher._renderSigs.has('P2')).toBe(false);
        expect(board.nodes['.opponent-frags'].textContent).toBe('0 frags');
        expect(board.element.style['--player-primary']).toBe('#22d3ee');
        // A light-blue player: the walls are deepened (board-walls.js).
        expect(board.element.style['--player-wall']).toBe('#1194a7');
        expect(board.garbageFill).toBe(board.nodes['.opponent-garbage-fill']);
        expect(board.garbageFill.style.height).toBe('5%');
        expect(board.garbageSegments.children[0].style.background).toBe('#f00');
    });

    it('recaches a replacement card and its next-piece contexts', () => {
        const counts = counters();
        installDocument(counts);
        const board = makeBoard(counts);
        const watcher = makeWatcher(board);
        watcher.updateFromState([snapshot({ nextPieces: ['T', 'I'] })]);
        const fresh = makeBoard(counts);
        const nextContext = {};
        fresh.element.querySelectorAll = () => [{ getContext: () => nextContext }];
        board.element = fresh.element;
        watcher._lastNextPieces.set('P2', 'T,I');
        watcher._renderNextQueue.mockClear();

        watcher.updateFromState([snapshot({ nextPieces: ['T', 'I'] })]);

        expect(board.canvas).toBe(fresh.canvas);
        expect(board.garbageFill).toBe(fresh.garbageFill);
        expect(board.nextCtxs).toEqual([nextContext]);
        expect(watcher._renderNextQueue).toHaveBeenCalledWith([nextContext], ['T', 'I']);
    });

    it('rebinds next-piece canvases replaced inside an otherwise unchanged card', () => {
        const counts = counters();
        installDocument(counts);
        const board = makeBoard(counts);
        const watcher = makeWatcher(board);
        const oldCanvas = node(counts);
        board.nodes.nextCanvas = oldCanvas;
        board.nextCtxs = [{ canvas: oldCanvas }];
        const state = snapshot({ nextPieces: ['T', 'I'] });
        watcher.updateFromState([state]);
        const freshCanvas = node(counts);
        const freshContext = { canvas: freshCanvas };
        freshCanvas.getContext = () => freshContext;
        board.nodes.nextCanvas = freshCanvas;
        board.element.querySelectorAll = () => [freshCanvas];
        watcher._renderNextQueue.mockClear();

        watcher.updateFromState([state]);

        expect(board.nextCtxs).toEqual([freshContext]);
        expect(watcher._renderNextQueue).toHaveBeenCalledWith([freshContext], ['T', 'I']);
    });

    it('recovers children restored in a later update after temporary removal', () => {
        const counts = counters();
        installDocument(counts);
        const board = makeBoard(counts);
        const watcher = makeWatcher(board);
        const state = snapshot({ garbagePending: 3 });
        watcher.updateFromState([state]);
        delete board.nodes['.opponent-frags'];
        delete board.nodes['.opponent-garbage-fill'];
        watcher.updateFromState([state]);
        expect(board._hud.complete).toBe(false);
        expect(board.garbageFill).toBe(null);
        board.nodes['.opponent-frags'] = node(counts);
        board.nodes['.opponent-garbage-fill'] = node(counts);
        watcher.updateFromState([state]);
        expect(board.nodes['.opponent-frags'].textContent).toBe('0 frags');
        expect(board.garbageFill.style.height).toBe('15%');
        expect(board._hud.complete).toBe(true);
    });

    it('retains waiting, death/revival and disconnect transitions while avoiding repeated class writes', () => {
        const counts = counters();
        installDocument(counts);
        const board = makeBoard(counts);
        const watcher = makeWatcher(board);
        watcher.updateFromState([snapshot({ isAlive: false })]);
        expect(board.element.classList.contains('dead')).toBe(true);
        expect(watcher._showOpponentDeathAnimation).toHaveBeenCalledTimes(1);
        watcher.updateFromState([snapshot({ isAlive: false, awaitingSpawn: true })]);
        expect(board.element.classList.contains('dead')).toBe(false);
        expect(board.element.classList.contains('waiting')).toBe(true);
        expect(watcher._clearOpponentDeathState).toHaveBeenCalledTimes(1);
        watcher.updateFromState([snapshot({ isDisconnected: true })]);
        expect(board.element.classList.contains('waiting')).toBe(false);
        expect(watcher._clearOpponentWaitingOverlay).toHaveBeenCalledTimes(1);
        expect(watcher._showDisconnectOverlay).toHaveBeenCalledTimes(1);
        Object.assign(counts, counters());
        watcher.updateFromState([snapshot({ isDisconnected: true })]);
        expect(counts.classes).toBe(0);
        expect(watcher._showDisconnectOverlay).toHaveBeenCalledTimes(1);
        watcher.updateFromState([snapshot()]);
        expect(watcher._hideDisconnectOverlay).toHaveBeenCalledTimes(2);
    });

    it('uses the full rendered garbage signature for the spotlight too', () => {
        const counts = counters();
        installDocument(counts);
        const board = makeBoard(counts);
        const watcher = makeWatcher();
        watcher._spotlightGarbage = board;
        const garbageQueue = queue([{ type: 'line', color: '#f00' }]);
        watcher._updateSpotlightGarbage(snapshot({ garbageQueue }));
        garbageQueue.entries[0].color = '#0f0';
        watcher._updateSpotlightGarbage(snapshot({ garbageQueue }));
        expect(board.garbageSegments.children[0].style.background).toBe('#0f0');
        expect(counts.clears).toBe(2);
    });

    it('rebuilds no meter while the snapshot and render feeds alternate (audit P3)', () => {
        const counts = counters();
        installDocument(counts);
        const board = makeBoard(counts);
        const watcher = makeWatcher(board);
        const entries = [1, 2, 3].map(() => ({ type: 'line', color: '#f87171' }));
        const frame = snapshot({ garbageQueue: queue(entries), garbagePending: 3 });
        const meta = snapshot({ garbagePending: 3, garbageEntries: entries });
        watcher.updateFromState([frame]);
        Object.assign(counts, counters());

        // One second of a peer: a snapshot every other frame, a render frame every frame.
        for (let f = 0; f < 60; f++) {
            if (f % 2 === 0) watcher.updateFromState([meta], { garbage: false });
            watcher.updateFromState([frame]);
        }

        expect(counts).toEqual(counters());
        expect(board.garbageSegments.children).toHaveLength(1);
    });

    it('restates a board\'s out or in state with no style writes (audit P9)', () => {
        const counts = counters();
        installDocument(counts);
        const board = makeBoard(counts);
        const watcher = makeWatcher(board);
        delete watcher.setOpponentDeadState; // the real path, into the tile's effects
        const fx = Object.assign(Object.create(CanvasBoardEffects.prototype), {
            overlayCanvas: node(counts), baseCanvas: node(counts), chainCount: 0,
        });
        watcher._boardEffects.set('P2', fx);

        watcher.updateFromState([snapshot({ isAlive: false })]);
        expect(fx.baseCanvas.style.filter).toContain('grayscale(100%)');
        Object.assign(counts, counters());
        for (let i = 0; i < 60; i++) watcher.updateFromState([snapshot({ isAlive: false })]);
        expect(counts).toEqual(counters());

        watcher.updateFromState([snapshot()]);
        expect(fx.baseCanvas.style.filter).toBe('none');
        expect(fx.baseCanvas.style.opacity).toBe('1');
        Object.assign(counts, counters());
        for (let i = 0; i < 60; i++) watcher.updateFromState([snapshot()]);
        expect(counts).toEqual(counters());
    });
});

function spotlightFixture({
    width = 440, height = 650, viewport = 720, startWidth = '',
} = {}) {
    const counts = counters();
    const observers = [];
    const visibilityObservers = [];
    vi.stubGlobal('ResizeObserver', class {
        constructor(callback) { this.callback = callback; this.targets = []; this.disconnect = vi.fn(); observers.push(this); }
        observe(target) { this.targets.push(target); }
    });
    vi.stubGlobal('MutationObserver', class {
        constructor(callback) {
            this.callback = callback;
            this.observe = vi.fn();
            this.disconnect = vi.fn();
            visibilityObservers.push(this);
        }
    });
    const stage = node(counts);
    const panel = node(counts);
    const card = node(counts);
    const canvas = node(counts);
    card.style.width = startWidth;
    const layout = { width, height, viewport, card };
    Object.defineProperty(stage, 'clientHeight', { get() { counts.reads++; return layout.height; } });
    Object.defineProperty(panel, 'clientWidth', { get() { counts.reads++; return layout.width; } });
    stage.contains = (child) => child === canvas;
    panel.contains = (child) => child === canvas;
    canvas.closest = (selector) => {
        counts.selectors++;
        return selector === '.spectator-spotlight-stage' ? stage : panel;
    };
    canvas.getContext = () => ({});
    vi.stubGlobal('document', {
        getElementById() { counts.selectors++; return layout.card; },
        createElement() { return node(counts); },
    });
    vi.stubGlobal('window', {
        get innerHeight() { return layout.viewport; },
        removeEventListener: vi.fn(),
    });
    const watcher = makeWatcher();
    watcher.setSpotlight(canvas);
    return { watcher, counts, observers, visibilityObservers, layout, stage, panel, card, canvas };
}

describe('spectator spotlight layout ownership', () => {
    it('does not query or measure stable spotlight layout across animation frames', () => {
        const { watcher, counts, canvas } = spotlightFixture();
        const player = snapshot({ grid: Array.from({ length: 24 }, () => Array(10).fill(0)) });
        watcher.allPlayers = [player];
        watcher._opponentDirtyCheck = true;
        watcher._renderSpotlight();
        watcher._renderMiniBoard.mockClear();
        Object.assign(counts, counters());

        for (let i = 0; i < 120; i++) watcher._renderSpotlight();

        expect(canvas.style.width).toBe('325px');
        expect(canvas.style.height).toBe('650px');
        expect(counts).toEqual(counters());
        expect(watcher._renderMiniBoard).not.toHaveBeenCalled();
    });

    it('remeasures after observed stage/panel and window resizes, preserving board aspect', () => {
        const { watcher, layout, observers, canvas, stage, panel } = spotlightFixture();
        expect(observers[0].targets).toEqual([stage, panel]);
        layout.height = 500;
        observers[0].callback();
        watcher._resizeSpotlight();
        expect(canvas.style.width).toBe('250px');
        expect(canvas.style.height).toBe('500px');
        layout.width = 180;
        watcher._handleResize();
        watcher._resizeSpotlight();
        expect(canvas.style.width).toBe('180px');
        expect(canvas.style.height).toBe('360px');
    });

    it('avoids repeated hidden measurements and updates immediately when the stage becomes visible', () => {
        const { watcher, layout, observers, canvas, counts } = spotlightFixture();
        layout.height = 0;
        observers[0].callback();
        watcher._resizeSpotlight();
        Object.assign(counts, counters());
        for (let i = 0; i < 60; i++) watcher._resizeSpotlight();
        expect(counts).toEqual(counters());
        layout.height = 420;
        observers[0].callback();
        watcher._resizeSpotlight();
        expect(canvas.style.height).toBe('420px');
        expect(canvas.style.width).toBe('210px');
    });

    it('invalidates mode visibility/class changes before the next frame and retires visibility observers', () => {
        const { watcher, layout, visibilityObservers, canvas, panel } = spotlightFixture();
        const observer = visibilityObservers[0];
        expect(observer.observe).toHaveBeenCalledWith(panel, {
            attributes: true, attributeFilter: ['class', 'style', 'hidden'],
        });
        layout.height = 480;
        observer.callback();
        watcher._resizeSpotlight();
        expect(canvas.style.height).toBe('480px');
        watcher.setSpotlight(canvas);
        expect(observer.disconnect).toHaveBeenCalledTimes(1);
        observer.callback();
        expect(watcher._spotlightLayout.dirty).toBe(false);
        const active = visibilityObservers[1];
        watcher.destroy();
        expect(active.disconnect).toHaveBeenCalledTimes(1);
        expect(watcher._spotlightVisibilityObserver).toBe(null);
    });

    it('reserves garbage-column width when binding changes without a panel resize', () => {
        const { watcher, canvas, counts } = spotlightFixture({ width: 300, height: 1000, viewport: 1000 });
        expect(canvas.style.width).toBe('300px');
        const meter = node(counts);
        watcher._spotlightGarbage = { garbageMeter: meter };
        watcher._resizeSpotlight();
        expect(canvas.style.width).toBe('274px');
        expect(meter.style.height).toBe('548px');
        watcher._spotlightGarbage = null;
        watcher._resizeSpotlight();
        expect(canvas.style.width).toBe('300px');
    });

    it('sizes immediately after switching players and the header callback changes layout', () => {
        const { watcher, canvas, layout } = spotlightFixture();
        watcher.allPlayers = [snapshot()];
        watcher.onSpotlightChange = vi.fn(() => { layout.height = 400; });
        watcher.setSpotlightPlayer('P2');
        expect(watcher.onSpotlightChange).toHaveBeenCalledWith(watcher.allPlayers[0]);
        expect(canvas.style.width).toBe('200px');
        expect(canvas.style.height).toBe('400px');
    });

    it('rewires a replaced card once and retires the old layout observer', () => {
        const {
            watcher, layout, observers, card, counts,
        } = spotlightFixture();
        card.isConnected = false;
        layout.card = node(counts);
        watcher._resizeSpotlight();
        expect(observers[0].disconnect).toHaveBeenCalledTimes(1);
        expect(card.style.width).toBe('');
        expect(layout.card.style.width).toBe('365px');
        Object.assign(counts, counters());
        watcher._resizeSpotlight();
        expect(counts).toEqual(counters());
    });

    it('retires old observers on canvas re-registration and ignores their late callbacks', () => {
        const { watcher, canvas, observers } = spotlightFixture();
        const oldObserver = observers[0];
        watcher.setSpotlight(canvas);
        expect(oldObserver.disconnect).toHaveBeenCalledTimes(1);
        expect(watcher._spotlightLayout.dirty).toBe(false);
        oldObserver.callback();
        expect(watcher._spotlightLayout.dirty).toBe(false);
        observers[1].callback();
        expect(watcher._spotlightLayout.dirty).toBe(true);
    });

    it.each(['', '240px'])('restores the player card width %j after watching and resizing', (startWidth) => {
        const {
            watcher, canvas, card, layout,
        } = spotlightFixture({ startWidth });
        expect(card.style.width).toBe('365px');
        watcher.setSpotlight(canvas);
        layout.height = 500;
        watcher._handleResize();
        watcher._resizeSpotlight();
        expect(card.style.width).toBe('290px');
        watcher.destroy();
        expect(card.style.width).toBe(startWidth);
    });

    it('leaves a replacement card width alone during late disposal', () => {
        const { watcher, card } = spotlightFixture();
        card.style.width = '202px';
        watcher.destroy();
        expect(card.style.width).toBe('202px');
    });

    it('disconnects the spotlight observer and clears references on disposal', () => {
        const { watcher, observers } = spotlightFixture();
        watcher.destroy();
        expect(observers[0].disconnect).toHaveBeenCalledTimes(1);
        expect(watcher._spotlightResizeObserver).toBe(null);
        expect(watcher._spotlightLayout).toBe(null);
        expect(watcher.spotlightCanvas).toBe(null);
        observers[0].callback();
        expect(watcher._spotlightLayout).toBe(null);
    });
});
