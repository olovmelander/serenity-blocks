import { readFileSync } from 'node:fs';
import {
    afterEach,
    beforeEach,
    describe,
    expect,
    it,
    vi,
} from 'vitest';
import { OdysseyBoardController } from '../../src/rendering/odyssey/OdysseyBoardController.js';
import {
    preloadAsyncRenderPipelines,
    resetAsyncRenderPipelinesForTests,
} from '../../src/rendering/async-render-pipelines.js';

/**
 * Perf plan 2026-12-09, step 4: the map's warm-up under the loading cover was the first to draw
 * the post chain's quads (the bloom's five passes, the output variants) and created their nine
 * pipelines synchronously, on the thread that draws the display: the cover stood still for
 * 0.1-0.2 s just before it faded. The warm-up now runs under a session that creates those quads'
 * pipelines off the frame, and the load waits for them before the map goes live.
 */
describe('Odyssey board: the warm-up\'s post chain compiles off the frame', () => {
    const stubWindow = (search = '') => vi.stubGlobal('window', {
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        location: { search },
    });

    function createBoard() {
        const controller = new OdysseyBoardController({ clientWidth: 1280, clientHeight: 720 });
        controller.renderer = { domElement: null };
        controller.isWebGPU = true;
        controller._compileTimings = {};
        return controller;
    }

    function fakeSession(inFlight) {
        const session = {
            stats: { async: 9, syncExempt: 2, failed: 0 },
            inFlight,
            uncoverComposite: vi.fn(() => 0),
            end: vi.fn(),
        };
        return session;
    }

    beforeEach(async () => {
        vi.spyOn(console, 'log').mockImplementation(() => {});
        vi.spyOn(console, 'warn').mockImplementation(() => {});
        stubWindow();
        // A backend class of the test's own: no session here ever reaches a real GPU call.
        await preloadAsyncRenderPipelines(() => Promise.resolve({
            WebGPUBackend: class { createRenderPipeline() {} },
        }));
    });

    afterEach(() => {
        vi.useRealTimers();
        resetAsyncRenderPipelinesForTests();
        vi.restoreAllMocks();
        vi.unstubAllGlobals();
    });

    it('opens a session for the post chain\'s quads alone, composite included', async () => {
        const controller = createBoard();
        const session = await controller._beginCoveredWarmPipelines();
        expect(session).toMatchObject({
            label: 'odyssey-board-warmup', active: true, quadsOnly: true, compositeCovered: true, buildBudgetMs: 0,
        });
        expect(session.owns(controller.renderer)).toBe(true);
        expect(session.owns({ domElement: null })).toBe(false);
        session.end();
    });

    it('opens none on WebGL2, when rolled back, without a warm-up, or on a board torn down', async () => {
        const webgl = createBoard();
        webgl.isWebGPU = false;
        expect(await webgl._beginCoveredWarmPipelines()).toBeNull();

        const noWarm = createBoard();
        noWarm._skipPreRevealWarmup = true;
        expect(await noWarm._beginCoveredWarmPipelines()).toBeNull();

        const gone = createBoard();
        gone._disposed = true;
        expect(await gone._beginCoveredWarmPipelines()).toBeNull();

        stubWindow('?odysseyWarmPipelinesAsync=0');
        expect(await createBoard()._beginCoveredWarmPipelines()).toBeNull();
    });

    it('waits for the pipelines the warm-up asked for, then ends the session', async () => {
        vi.useFakeTimers();
        const controller = createBoard();
        const session = fakeSession(3);
        const ended = controller._endCoveredWarmPipelines(session);
        await vi.advanceTimersByTimeAsync(40);
        expect(session.uncoverComposite).not.toHaveBeenCalled();
        expect(session.end).not.toHaveBeenCalled();

        session.inFlight = 0;
        await vi.advanceTimersByTimeAsync(8);
        await ended;
        expect(session.uncoverComposite).toHaveBeenCalledOnce();
        expect(session.end).toHaveBeenCalledOnce();
        expect(controller._warmPipelineStats).toMatchObject({
            async: 9, syncExempt: 2, failed: 0, forcedComposites: 0, stillCompiling: 0,
        });
        expect(controller._compileTimings['warm-pipelines-wait']).toBe(controller._warmPipelineStats.waitMs);
        expect(controller._warmPipelineStats.waitMs).toBeGreaterThanOrEqual(40);
        expect(controller._warmPipelineStats.waitMs).toBeLessThan(60);
    });

    it('does not wait at all when everything has landed', async () => {
        const controller = createBoard();
        const session = fakeSession(0);
        await controller._endCoveredWarmPipelines(session);
        expect(session.uncoverComposite).toHaveBeenCalledOnce();
        expect(session.end).toHaveBeenCalledOnce();
        expect(controller._warmPipelineStats.waitMs).toBeLessThan(20);
    });

    it('gives up at its limit: a composite still compiling is created at once', async () => {
        vi.useFakeTimers();
        const controller = createBoard();
        const session = fakeSession(1);
        session.uncoverComposite = vi.fn(() => 1);
        const ended = controller._endCoveredWarmPipelines(session);
        await vi.advanceTimersByTimeAsync(1490);
        expect(session.end).not.toHaveBeenCalled();
        await vi.advanceTimersByTimeAsync(20);
        await ended;
        expect(session.uncoverComposite).toHaveBeenCalledOnce();
        expect(session.end).toHaveBeenCalledOnce();
        expect(controller._warmPipelineStats).toMatchObject({ forcedComposites: 1, stillCompiling: 1 });
    });

    it('ends the session of a board torn down while it waited, and creates nothing', async () => {
        vi.useFakeTimers();
        const controller = createBoard();
        const session = fakeSession(2);
        const ended = controller._endCoveredWarmPipelines(session);
        await vi.advanceTimersByTimeAsync(12);
        controller._disposed = true;
        await vi.advanceTimersByTimeAsync(8);
        await ended;
        expect(session.uncoverComposite).not.toHaveBeenCalled();
        expect(session.end).toHaveBeenCalledOnce();
    });

    it('ends the session and lets the load go on when it fails, and takes no session for an answer', async () => {
        const controller = createBoard();
        await expect(controller._endCoveredWarmPipelines(null)).resolves.toBeUndefined();
        const session = fakeSession(0);
        session.uncoverComposite = vi.fn(() => { throw new Error('device lost'); });
        await expect(controller._endCoveredWarmPipelines(session)).resolves.toBeUndefined();
        expect(session.end).toHaveBeenCalledOnce();
    });

    it('brackets the warm-up in the load, and nothing else', () => {
        const source = readFileSync('src/rendering/odyssey/OdysseyBoardController.js', 'utf8');
        expect(source).toMatch(new RegExp([
            'const warmPipelines = await this\\._beginCoveredWarmPipelines\\(\\);',
            'await this\\._warmUpJourney\\(\\);',
            'await this\\._endCoveredWarmPipelines\\(warmPipelines\\);',
        ].join('\\s*')));
        expect(source.match(/_beginCoveredWarmPipelines\(\)/g)).toHaveLength(2);
    });
});
