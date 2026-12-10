import {
    afterEach,
    beforeEach,
    describe,
    expect,
    it,
    vi,
} from 'vitest';
import { createRevealHold } from '../../src/rendering/odyssey/warmup/reveal-hold.js';
import { OdysseyBoardController } from '../../src/rendering/odyssey/OdysseyBoardController.js';

/**
 * Perf plan 2026-12-09, step 4: the compiles the map leaves for after its reveal (the continuous
 * world, when the map opens where it is not drawn) started as the map went live under the loading
 * cover, and three's compile left one frame between turns of 8 ms or more for the whole 0.8 s
 * fade. They now wait for the cover to be gone.
 */
describe('Odyssey reveal hold', () => {
    beforeEach(() => {
        vi.useFakeTimers();
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    it('opens when it is told the cover has gone', async () => {
        const hold = createRevealHold();
        hold.begin();
        const opened = vi.fn();
        hold.wait().then(opened);
        await vi.advanceTimersByTimeAsync(800);
        expect(hold.settled).toBe(false);
        expect(opened).not.toHaveBeenCalled();

        hold.settle();
        await vi.advanceTimersByTimeAsync(0);
        expect(hold.settled).toBe(true);
        expect(opened).toHaveBeenCalledWith(true);
        expect(vi.getTimerCount()).toBe(0);
    });

    it('opens by itself at its limit, so nothing is stranded by a caller that never reports', async () => {
        const hold = createRevealHold({ maxMs: 2500 });
        hold.begin();
        const opened = vi.fn();
        hold.wait().then(opened);
        await vi.advanceTimersByTimeAsync(2499);
        expect(opened).not.toHaveBeenCalled();
        await vi.advanceTimersByTimeAsync(1);
        expect(opened).toHaveBeenCalledWith(true);
        expect(hold.settled).toBe(true);
    });

    it('is open at once for whoever asks after it opened, and begins no limit then', async () => {
        const hold = createRevealHold();
        hold.settle();
        hold.begin();
        expect(vi.getTimerCount()).toBe(0);
        await expect(hold.wait()).resolves.toBe(true);
    });

    it('keeps one limit however often it is begun, and opens once', async () => {
        const hold = createRevealHold({ maxMs: 100 });
        hold.begin();
        hold.begin();
        expect(vi.getTimerCount()).toBe(1);
        const opened = vi.fn();
        hold.wait().then(opened);
        hold.wait().then(opened);
        hold.settle();
        hold.settle();
        await vi.advanceTimersByTimeAsync(200);
        expect(opened).toHaveBeenCalledTimes(2);
    });

    it('lets its waiters go unopened when the board goes away', async () => {
        const hold = createRevealHold();
        hold.begin();
        const opened = vi.fn();
        hold.wait().then(opened);
        hold.dispose();
        await vi.advanceTimersByTimeAsync(5000);
        expect(opened).toHaveBeenCalledWith(false);
        expect(vi.getTimerCount()).toBe(0);

        hold.settle();
        hold.begin();
        expect(hold.settled).toBe(false);
        expect(vi.getTimerCount()).toBe(0);
        await expect(hold.wait()).resolves.toBe(false);
    });
});

describe('Odyssey board: the compiles left for after the reveal', () => {
    beforeEach(() => {
        vi.useFakeTimers();
        vi.stubGlobal('window', { addEventListener: vi.fn(), removeEventListener: vi.fn() });
        vi.spyOn(console, 'log').mockImplementation(() => {});
        vi.spyOn(console, 'warn').mockImplementation(() => {});
    });

    afterEach(() => {
        vi.useRealTimers();
        vi.restoreAllMocks();
        vi.unstubAllGlobals();
    });

    function createBoard({ deferred = true } = {}) {
        const controller = new OdysseyBoardController({ clientWidth: 1280, clientHeight: 720 });
        const group = { name: 'odyssey-act2-world' };
        controller.isActive = true;
        controller._compileTimings = {};
        controller.oneWorld = { group, dispose: vi.fn() };
        controller._prewarmGroup = vi.fn(async () => {});
        controller._beginLiveAsyncPipelines = vi.fn();
        controller._deferredCompileGroups = deferred
            ? [{ label: 'one-world', group: () => controller.oneWorld?.group }]
            : null;
        return { controller, group };
    }

    it('holds them while the cover fades, and starts them when the mode says it has gone', async () => {
        const { controller, group } = createBoard();
        controller._drainDeferredCompilesAfterReveal();
        await vi.advanceTimersByTimeAsync(860);
        expect(controller._prewarmGroup).not.toHaveBeenCalled();

        controller.startDeferredBackgroundLoading();
        await vi.advanceTimersByTimeAsync(0);
        expect(controller._prewarmGroup).toHaveBeenCalledOnce();
        expect(controller._prewarmGroup).toHaveBeenCalledWith(group, 'one-world (post-reveal)', { rethrow: true });
        expect(controller._oneWorldCompiled).toBe(true);
    });

    it('is not opened by the delayed start the board asks of itself as it goes live', async () => {
        const { controller } = createBoard();
        controller._drainDeferredCompilesAfterReveal();
        controller.startDeferredBackgroundLoading({ delayMs: 1800 });
        await vi.advanceTimersByTimeAsync(1000);
        expect(controller._prewarmGroup).not.toHaveBeenCalled();
    });

    it('starts them at the hold\'s limit when nobody reports the cover', async () => {
        const { controller } = createBoard();
        controller._drainDeferredCompilesAfterReveal();
        await vi.advanceTimersByTimeAsync(2499);
        expect(controller._prewarmGroup).not.toHaveBeenCalled();
        await vi.advanceTimersByTimeAsync(1);
        expect(controller._prewarmGroup).toHaveBeenCalledOnce();
    });

    it('starts them as the map goes live when the hold is switched off', async () => {
        const { controller } = createBoard();
        controller.holdRevealCompiles = false;
        controller._drainDeferredCompilesAfterReveal();
        await vi.advanceTimersByTimeAsync(0);
        expect(controller._prewarmGroup).toHaveBeenCalledOnce();
        expect(vi.getTimerCount()).toBe(0);
    });

    it('reads the switch from the URL', () => {
        vi.stubGlobal('window', {
            addEventListener: vi.fn(),
            removeEventListener: vi.fn(),
            location: { search: '?odysseyHoldRevealCompiles=0' },
        });
        expect(new OdysseyBoardController({ clientWidth: 1280, clientHeight: 720 }).holdRevealCompiles).toBe(false);
        vi.stubGlobal('window', {
            addEventListener: vi.fn(),
            removeEventListener: vi.fn(),
            location: { search: '' },
        });
        expect(new OdysseyBoardController({ clientWidth: 1280, clientHeight: 720 }).holdRevealCompiles).toBe(true);
    });

    it('begins no hold when nothing was left for after the reveal', async () => {
        const { controller } = createBoard({ deferred: false });
        controller._drainDeferredCompilesAfterReveal();
        await vi.advanceTimersByTimeAsync(0);
        expect(controller._prewarmGroup).not.toHaveBeenCalled();
        expect(vi.getTimerCount()).toBe(0);
    });

    it('compiles nothing for a board that went away under the cover', async () => {
        const { controller } = createBoard();
        controller._drainDeferredCompilesAfterReveal();
        controller._disposed = true;
        controller._revealHold.dispose();
        await vi.advanceTimersByTimeAsync(5000);
        expect(controller._prewarmGroup).not.toHaveBeenCalled();
        expect(vi.getTimerCount()).toBe(0);
    });

    it('compiles nothing for a board that is no longer active when the cover has gone', async () => {
        const { controller } = createBoard();
        controller._drainDeferredCompilesAfterReveal();
        controller.isActive = false;
        controller.startDeferredBackgroundLoading();
        await vi.advanceTimersByTimeAsync(0);
        expect(controller._prewarmGroup).not.toHaveBeenCalled();
    });
});
