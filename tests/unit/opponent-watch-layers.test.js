import {
    afterEach, describe, expect, it, vi,
} from 'vitest';
import { OpponentWatchManager } from '../../src/ui/opponent-watch-manager.js';

let watcher;
afterEach(() => {
    watcher?.destroy();
    watcher = null;
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
});

function context() {
    const canvas = new EventTarget();
    canvas.getBoundingClientRect = () => ({ width: 290, height: 580 });
    const ctx = {
        canvas, drawImage: vi.fn(), fillRect: vi.fn(), clearRect: vi.fn(), isContextLost: vi.fn(() => false),
    };
    canvas.getContext = () => ctx;
    return ctx;
}

function field(style = { renderMode: 'solid' }, container = null) {
    const createElement = vi.fn(() => context().canvas);
    vi.stubGlobal('document', { createElement });
    vi.spyOn(OpponentWatchManager.prototype, 'startAnimationLoop').mockImplementation(() => {});
    vi.spyOn(OpponentWatchManager.prototype, 'setupEventListeners').mockImplementation(() => {});
    watcher = new OpponentWatchManager(container);
    watcher.styleManager = { getStyleForPiece: () => style, destroy: vi.fn() };
    watcher._drawCohesiveGrid = vi.fn();
    watcher._drawCurrentPiece = vi.fn();
    watcher._drawGhostPiece = vi.fn();
    watcher._fieldLayout = { block: 12 };
    const grid = Array.from({ length: 24 }, () => Array(10).fill(null));
    grid[23][2] = { type: 'GARBAGE', color: '#334455', id: 8 };
    const currentPiece = {
        type: 'O', shape: [[1, 1], [1, 1]], x: 1, y: 7, rotation: 0,
    };
    const player = { id: 'guest', grid, currentPiece };
    const ctx = context();
    watcher.watchedPlayers = [player.id];
    watcher.allPlayers = [player];
    watcher.playerBoards.set(player.id, { ctx, canvas: ctx.canvas });
    return {
        player, ctx, createElement, paint: () => watcher._animate(),
    };
}

describe('opponent preview layers', () => {
    it('only paints visible previews and reveals the latest queue on resize without another packet', () => {
        const { player, paint } = field({ color: '#22d3ee', renderMode: 'glow' });
        player.grid = null;
        const styles = vi.spyOn(watcher, '_getStyleConfig');
        const board = watcher.playerBoards.get(player.id);
        board.nextCtxs = [context(), context(), context()];
        for (const ctx of board.nextCtxs) {
            vi.spyOn(ctx.canvas, 'getBoundingClientRect');
            for (const op of ['save', 'restore', 'beginPath', 'rect', 'fill']) ctx[op] = vi.fn();
            ctx.createLinearGradient = () => ({ addColorStop: vi.fn() });
        }
        const [first, second, third] = board.nextCtxs;
        const update = (pieces) => {
            player.nextPieces = pieces;
            board.pendingPreview = pieces;
            paint();
        };
        watcher.setFieldLayout({ block: 21, rows: 1, columns: 1 });
        update(['T', 'L', 'O']);
        update(['T', 'I', 'J']);
        expect(first.fill).toHaveBeenCalledOnce();
        expect(second.canvas.getBoundingClientRect).not.toHaveBeenCalled();
        expect(third.clearRect).not.toHaveBeenCalled();

        watcher.setFieldLayout({ block: 22, rows: 1, columns: 1 });
        paint();
        expect(styles.mock.calls.map(([piece]) => piece)).toEqual(['T', 'T', 'I', 'J']);
        watcher.setFieldLayout({ block: 12, rows: 1, columns: 1 });
        update([]);
        expect(second.clearRect).toHaveBeenCalledOnce();
        watcher.setFieldLayout({ block: 22, rows: 1, columns: 1 });
        paint();
        expect(second.clearRect).toHaveBeenCalledTimes(2);
        expect(third.clearRect).toHaveBeenCalledTimes(2);
    });
});

describe('opponent settled grid layers', () => {
    it('keeps bounds, shapes and attacker colors separate across successive stack paints', () => {
        const { ctx } = field();
        delete watcher._drawCohesiveGrid;
        const ops = ['save', 'beginPath', 'rect', 'clip', 'restore', 'moveTo', 'lineTo', 'closePath', 'stroke', 'fill'];
        for (const op of ops) {
            ctx[op] = vi.fn();
        }
        ctx.createLinearGradient = () => ({ addColorStop: vi.fn() });
        const components = (grid) => {
            const parts = [];
            watcher._drawCohesiveGrid(ctx, grid, 10, new Map(), parts);
            return parts.map(({ x, y, shape }) => [x, y, shape]);
        };
        const red = { shapeKey: 'GARBAGE', color: '#ff2211' };
        const blue = { ...red, color: '#1122ff' };
        const grid = Array.from({ length: 24 }, () => Array(10).fill(null));
        grid[3][0] = red;
        grid[4].splice(0, 3, red, red, blue);
        grid[5][1] = red;
        grid[5][9] = red;
        grid[6][0] = red;
        const expected = [
            [0, 0, [[1, 1], [0, 1]]], [20, 0, [[1]]], [90, 10, [[1]]], [0, 20, [[1]]],
        ];
        expect(components(grid)).toEqual(expected);
        const full = Array.from({ length: 24 }, () => Array(10).fill(red));
        expect(components(full)).toEqual([[0, 0, Array.from({ length: 20 }, () => Array(10).fill(1))]]);
        expect(components(grid)).toEqual(expected);
    });

    it('reuses unchanged stacks while the ghost and active piece move, then paints an in-place lock', () => {
        const { player, ctx, paint } = field();
        paint();
        player.currentPiece.x++;
        paint();
        player.grid = structuredClone(player.grid);
        player.currentPiece.y++;
        paint();
        expect(watcher._drawCohesiveGrid).toHaveBeenCalledOnce();
        expect(watcher._drawCurrentPiece).toHaveBeenCalledTimes(3);
        expect(watcher._drawGhostPiece).toHaveBeenCalledTimes(3);
        expect(ctx.drawImage).toHaveBeenCalledTimes(3);
        player.grid[22][2] = { type: 'O', id: 9 };
        paint();
        expect(watcher._drawCohesiveGrid).toHaveBeenCalledTimes(2);
    });

    it('respects timed blind masks and cell reveals on each changed stack', () => {
        const { player, paint } = field();
        const cell = player.grid[23][2];
        paint();
        player.blind = { cells: [[232, 21]] };
        paint();
        const latest = () => watcher._drawCohesiveGrid.mock.calls.at(-1)[1][23][2];
        expect(latest()).toBeNull();
        player.blind.cells[0][1]--;
        player.currentPiece.x++;
        paint();
        expect(watcher._drawCohesiveGrid).toHaveBeenCalledTimes(2);
        player.blind = null;
        paint();
        expect(latest()).toBe(cell);
        cell.blind = 1;
        paint();
        expect(latest()).toBeNull();
        cell.blind = 0;
        paint();
        expect(latest()).toBe(cell);
        cell.color = '#223344';
        paint();
        expect(watcher._drawCohesiveGrid).toHaveBeenCalledTimes(6);
    });

    it('keeps tile and spotlight sizes independent and refreshes both on a palette change', () => {
        const { player, paint, createElement } = field();
        watcher.spotlightCtx = context();
        paint();
        player.currentPiece.x++;
        paint();
        expect(watcher._drawCohesiveGrid).toHaveBeenCalledTimes(2);
        watcher._onThemeOrSettingChange();
        paint();
        expect(watcher._drawCohesiveGrid).toHaveBeenCalledTimes(4);
        watcher._fieldLayout.block = 21;
        watcher._handleResize();
        paint();
        expect(watcher._drawCohesiveGrid).toHaveBeenCalledTimes(6);
        expect(createElement).toHaveBeenCalledTimes(2);
        expect(createElement.mock.results.map(({ value }) => value.width)).toEqual([210, 290]);
    });

    it.each([
        { renderMode: 'glow', effects: { pulse: true } },
        { renderMode: 'glow', rendererOverrides: { canvas: { pulse: true } } },
    ])('draws time-dependent styles directly (%j)', (style) => {
        const { player, paint, ctx } = field(style);
        paint();
        player.currentPiece.x++;
        paint();
        expect(watcher._drawCohesiveGrid).toHaveBeenCalledTimes(2);
        expect(ctx.drawImage).not.toHaveBeenCalled();
    });

    it('keeps sampling pulse opacity while reusing the stack geometry between locks', () => {
        const { player, paint, ctx } = field({
            renderMode: 'glow',
            effects: {
                pulse: true, pulseSpeed: Math.PI / 2, pulseAmplitude: 0.25, glowRadius: 4, glowIntensity: 0.6,
            },
        });
        delete watcher._drawCohesiveGrid; // Use the real connected components and canvas drawing.
        const group = vi.spyOn(watcher, '_getCellId');
        const clock = vi.spyOn(Date, 'now').mockReturnValue(0);
        const alphas = [];
        for (const op of ['save', 'beginPath', 'rect', 'clip', 'restore', 'moveTo', 'lineTo', 'closePath', 'stroke']) {
            ctx[op] = vi.fn();
        }
        ctx.createLinearGradient = () => ({ addColorStop: vi.fn() });
        ctx.fill = () => alphas.push(ctx.globalAlpha);
        paint();
        expect(group).toHaveBeenCalled();
        group.mockClear();
        clock.mockReturnValue(1000);
        player.currentPiece.x++;
        paint();
        expect(alphas).toEqual([0.6, 0.75]);
        expect(group).not.toHaveBeenCalled();
        player.grid[21][2] = { type: 'I', id: 10 };
        paint();
        expect(group).toHaveBeenCalled();
        expect(alphas).toHaveLength(4);
    });

    it('falls back to direct drawing while a layer is unavailable and restores its contents', () => {
        const {
            player, ctx, paint, createElement,
        } = field();
        createElement.mockReturnValueOnce({ getContext: () => null });
        paint();
        expect(watcher._drawCohesiveGrid.mock.calls[0][0]).toBe(ctx);
        player.currentPiece.x++;
        paint();
        const layer = ctx.drawImage.mock.calls[0][0];
        layer.dispatchEvent(new Event('contextlost'));
        layer.getContext().isContextLost.mockReturnValueOnce(true);
        player.currentPiece.x++;
        paint();
        expect(watcher._drawCohesiveGrid.mock.calls.at(-1)[0]).toBe(ctx);
        player.currentPiece.x++;
        paint();
        expect(watcher._drawCohesiveGrid.mock.calls.at(-1)[0]).toBe(layer.getContext());
        expect(ctx.drawImage).toHaveBeenCalledTimes(2);
    });
});

describe('opponent canvas recovery', () => {
    it('keeps painting other boards and the spotlight when one tile repeatedly fails', () => {
        const { player, ctx, paint } = field();
        const other = { ...player, id: 'guest2' };
        const healthy = context();
        watcher.allPlayers.push(other);
        watcher.watchedPlayers.push(other.id);
        watcher.playerBoards.set(other.id, { ctx: healthy, canvas: healthy.canvas });
        const spotlight = context();
        watcher._resizeSpotlight = vi.fn();
        watcher._highlightSpotlightBoard = vi.fn();
        watcher.setSpotlight(spotlight.canvas);
        ctx.drawImage.mockImplementation(() => { throw new Error('one stuck tile'); });
        for (let frame = 1; frame <= 3; frame++) {
            player.currentPiece.y++;
            expect(paint).toThrow('one stuck tile');
            expect(healthy.drawImage).toHaveBeenCalledTimes(frame);
            expect(spotlight.drawImage).toHaveBeenCalledTimes(frame);
        }
        player.currentPiece.y++;
        spotlight.drawImage.mockImplementationOnce(() => { throw new Error('spotlight'); });
        expect(paint).toThrow(AggregateError);
        expect(healthy.drawImage).toHaveBeenCalledTimes(4);
        ctx.drawImage.mockReset();
        paint();
        expect(ctx.drawImage).toHaveBeenCalledOnce();
        expect(spotlight.drawImage).toHaveBeenCalledTimes(5);
    });

    it.each(['tile', 'spotlight'])('repaints a cleared %s when a failed move is undone', (surface) => {
        const { player, ctx, paint } = field();
        const target = surface === 'tile' ? ctx : context();
        if (surface === 'spotlight') {
            watcher._resizeSpotlight = vi.fn();
            watcher._highlightSpotlightBoard = vi.fn();
            watcher.setSpotlight(target.canvas);
        }
        paint();
        player.currentPiece.x++;
        target.drawImage.mockImplementationOnce(() => { throw new Error('after clear'); });
        expect(paint).toThrow('after clear');
        player.currentPiece.x--;
        paint();
        paint();
        expect(target.drawImage).toHaveBeenCalledTimes(3);
    });

    it('discards a partial animated layer before retrying the same board', () => {
        const { player, paint } = field({ renderMode: 'glow', effects: { pulse: true } });
        watcher._drawCohesiveGrid.mockImplementationOnce((ctx, grid, size, colors, parts) => {
            parts.push({ shape: [[1]] });
            throw new Error('partial grid');
        });
        expect(paint).toThrow('partial grid');
        paint();
        const board = watcher.playerBoards.get(player.id);
        expect(board.layer.parts).toEqual([]);
    });

    it('repaints unchanged boards after canvas restoration and detaches old surfaces', () => {
        const container = new EventTarget();
        const { ctx, paint } = field(undefined, container);
        const first = context();
        const next = context();
        watcher._resizeSpotlight = vi.fn();
        watcher._highlightSpotlightBoard = vi.fn();
        watcher.setSpotlight(first.canvas);
        const invalidated = vi.spyOn(watcher, '_invalidateBoardPaint');
        paint();
        paint();
        expect(ctx.drawImage).toHaveBeenCalledTimes(1);
        expect(first.drawImage).toHaveBeenCalledTimes(1);

        // The container captures contextrestored from its dynamically replaced tiles.
        container.dispatchEvent(new Event('contextrestored'));
        paint();
        paint();
        expect(ctx.drawImage).toHaveBeenCalledTimes(2);
        watcher.setSpotlight(next.canvas);
        paint();
        first.canvas.dispatchEvent(new Event('contextrestored'));
        paint();
        expect(next.drawImage).toHaveBeenCalledTimes(1);
        next.canvas.dispatchEvent(new Event('contextrestored'));
        paint();
        paint();
        expect(next.drawImage).toHaveBeenCalledTimes(2);

        watcher.destroy();
        watcher = null;
        container.dispatchEvent(new Event('contextrestored'));
        next.canvas.dispatchEvent(new Event('contextrestored'));
        expect(invalidated).toHaveBeenCalledTimes(2);
    });

    it.each(['tile', 'spotlight'])('retries the same %s after one draw throws', (surface) => {
        const { ctx } = field();
        const target = surface === 'tile' ? ctx : context();
        if (surface === 'spotlight') {
            watcher._resizeSpotlight = vi.fn();
            watcher._highlightSpotlightBoard = vi.fn();
            watcher.setSpotlight(target.canvas);
        }
        target.drawImage.mockImplementationOnce(() => { throw new Error('one failed draw'); });
        const frames = new Map();
        let nextId = 1;
        vi.stubGlobal('requestAnimationFrame', (draw) => {
            const id = nextId++;
            frames.set(id, draw);
            return id;
        });
        vi.stubGlobal('cancelAnimationFrame', (id) => frames.delete(id));
        const frame = () => {
            const [[id, draw]] = frames;
            frames.delete(id);
            draw();
        };
        OpponentWatchManager.prototype.startAnimationLoop.mockRestore();
        watcher.startAnimationLoop();
        expect(frame).toThrow('one failed draw');
        expect(frames.size).toBe(1);
        frame();
        frame();
        expect(target.drawImage).toHaveBeenCalledTimes(2);
        watcher.stopAnimationLoop();
        expect(frames.size).toBe(0);
    });
});
