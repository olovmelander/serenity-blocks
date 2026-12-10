import {
    afterEach, beforeEach, describe, expect, it, vi,
} from 'vitest';
import { OdysseyBoardController } from '../../src/rendering/odyssey/OdysseyBoardController.js';

/**
 * The map's adaptive quality sits out the transitions drawn over it
 * (OdysseyBoardController.holdAdaptiveQuality; audit 2026-12-09, §14).
 *
 * Measured before: the map lost a step of resolution on the first frame after every return from
 * an orb (1.0, 0.9, 0.8, 0.7, 0.65 over four returns). That frame's evaluation read the frames
 * recorded while the orb's gate was closing over the map, and the next one the frames the return's
 * gate opened on. Neither says anything about the map.
 */
const REST_MS = 4.2; // a frame at 240 Hz
const GATE_MS = 9; // a frame under a gate

function createBoard() {
    const controller = new OdysseyBoardController({ clientWidth: 1600, clientHeight: 900 });
    controller.renderer = {
        domElement: { addEventListener: vi.fn(), removeEventListener: vi.fn(), style: {} },
        dispose: vi.fn(),
        getSize: vi.fn((target) => Object.assign(target, { x: 1600, y: 900 })),
        setPixelRatio: vi.fn(),
        setSize: vi.fn(),
    };
    controller.camera = { aspect: 16 / 9, updateProjectionMatrix: vi.fn() };
    controller.scene = { traverse: vi.fn() };
    controller.postProcessingStack = { dispose: vi.fn(), resize: vi.fn() };
    controller._applyChapterMusic = vi.fn();
    controller.animate = vi.fn();
    // The live map, past its start: the cinematic post chain on, the background warm done.
    controller.cinematicJourneyActive = true;
    controller._bgRenderWarmComplete = true;
    controller.adaptiveQualityEnabled = true;
    controller.adaptiveQuality.setEnabled(true);
    controller.adaptiveTargetFrameRate = 240;
    controller._applyRenderScale = vi.fn();
    controller._adaptiveCtx.applyRenderScale = (scale) => controller._applyRenderScale(scale);
    return controller;
}

describe('the map\'s adaptive quality sits out the transitions over it', () => {
    let clock;

    /** Draw `count` frames of `ms` each. */
    function frames(controller, count, ms) {
        for (let i = 0; i < count; i++) {
            clock += ms;
            controller._tickAdaptiveQuality(ms);
        }
    }

    /** An orb, start to finish: the gate closes over the map, the orb is played, the map resumes. */
    function playAnOrb(controller) {
        controller.holdAdaptiveQuality(); // OdysseyMode._lockOdysseyBoardForLaunch
        frames(controller, 95, GATE_MS); // 0.85 s of gate, then the blackout
        controller.pauseRendering();
        clock += 20000;
        controller.resumeRendering();
        frames(controller, 140, GATE_MS); // 1.26 s: the return's gate opens, the interface repaints
        frames(controller, 1500, REST_MS); // 6.3 s at rest on the map
    }

    beforeEach(() => {
        clock = 100000;
        vi.spyOn(performance, 'now').mockImplementation(() => clock);
        vi.stubGlobal('window', {
            innerHeight: 900, devicePixelRatio: 1.5, addEventListener: vi.fn(), removeEventListener: vi.fn(),
        });
        vi.stubGlobal('document', {
            hidden: false, addEventListener: vi.fn(), removeEventListener: vi.fn(), body: {}, documentElement: {},
        });
        vi.stubGlobal('cancelAnimationFrame', vi.fn());
        vi.spyOn(console, 'log').mockImplementation(() => {});
    });

    afterEach(() => {
        vi.restoreAllMocks();
        vi.unstubAllGlobals();
    });

    it('keeps its resolution through four orbs in a row', () => {
        const controller = createBoard();
        frames(controller, 400, REST_MS);
        for (let orb = 0; orb < 4; orb++) playAnOrb(controller);
        expect(controller.adaptiveQuality.getRenderScale()).toBe(1);
        expect(controller._applyRenderScale).not.toHaveBeenCalled();
    });

    it('lost a step at every return without the hold (what the hold is for)', () => {
        const controller = createBoard();
        controller.holdAdaptiveQuality = () => {};
        frames(controller, 400, REST_MS);
        const scales = [];
        for (let orb = 0; orb < 4; orb++) {
            playAnOrb(controller);
            scales.push(controller.adaptiveQuality.getRenderScale());
        }
        expect(scales[0]).toBeLessThan(1);
        expect(scales[3]).toBeLessThan(scales[0]);
    });

    it('records nothing during a hold and starts from an empty window after it', () => {
        const controller = createBoard();
        frames(controller, 400, REST_MS);
        const quality = controller.adaptiveQuality;
        const record = vi.spyOn(quality, 'recordFrame');
        const update = vi.spyOn(quality, 'update');
        const reset = vi.spyOn(quality, 'resetFrameWindow');

        controller.isRenderingPaused = true;
        controller.resumeRendering();
        const resumedAt = clock;
        frames(controller, 400, REST_MS); // 1.68 s: inside the hold
        expect(record).not.toHaveBeenCalled();
        expect(update).not.toHaveBeenCalled();
        expect(reset).not.toHaveBeenCalled();

        frames(controller, 100, REST_MS); // past 2 s
        expect(reset).toHaveBeenCalledTimes(1);
        expect(reset.mock.calls[0][0]).toBeGreaterThanOrEqual(resumedAt + 2000);
        expect(reset.mock.calls[0][0]).toBeLessThan(resumedAt + 2000 + REST_MS * 2);
        expect(record).toHaveBeenCalled();
    });

    it('never shortens a hold already running, and still answers real pressure after it', () => {
        const controller = createBoard();
        frames(controller, 400, REST_MS);
        controller.holdAdaptiveQuality(5000);
        controller.holdAdaptiveQuality(); // 2 s: the longer one stands
        const record = vi.spyOn(controller.adaptiveQuality, 'recordFrame');
        frames(controller, 1000, REST_MS); // 4.2 s
        expect(record).not.toHaveBeenCalled();

        // A map that really is slow, long after any transition: the scale steps down as before.
        frames(controller, 400, REST_MS);
        frames(controller, 1200, GATE_MS);
        expect(controller.adaptiveQuality.getRenderScale()).toBeLessThan(1);
        expect(controller._applyRenderScale).toHaveBeenCalled();
    });
});
