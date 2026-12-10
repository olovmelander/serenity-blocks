/**
 * The portal gate drawn OFF the main thread (portal-gate.worker.js runs this).
 *
 * Why (Odyssey flow audit, 2026-10-23): the gate's passage is what the player watches while the
 * orb's theme builds, and that build is main-thread work the gate cannot shorten: measured on the
 * dev laptop, Geode's createScene held the main thread 151 ms and its first frame 119 ms, Stellar
 * Drift's 214 ms, Fall's 176 + 209 ms. Drawn by main-thread rAF, the passage froze for each of
 * them. On an OffscreenCanvas in a worker it keeps streaming: the page posts each frame's
 * description (where the gate is, how open, its rim and light), the worker owns the passage's own
 * clock and travel, and when the page goes quiet for longer than a frame and a half of the
 * display (gateWorkerStallMs) it keeps drawing the last description on its own frames, in real
 * time.
 *
 * Messages in: { type: 'start', id, canvas, qualityPreset, palette, look, flash, width, height,
 * dpr } (the canvas transferred), { type: 'frame', id, frame }, { type: 'resize', id, width,
 * height, dpr }, { type: 'stop', id }, { type: 'warm', qualityPreset, look } (bakes the sprites
 * early: the wall and the matter of the chapter the player is in).
 */
import { advancePortalTravel, createPortalGate, drawPortalGate } from './portal-gate.js';

/**
 * No frame from the page for this long: it is busy. A frame and a half at 60 Hz, which is also
 * the wait while the display's own cadence is not known yet, and the longest the wait ever is.
 */
export const GATE_WORKER_STALL_MS = 24;

/** The shortest the wait ever is (a frame and a half at 240 Hz), however fast the display. */
export const GATE_WORKER_STALL_FLOOR_MS = 6;

/** Two of the worker's frames closer than this are one (a clock that repeats itself). */
const MIN_FRAME_MS = 2;

/**
 * How long the page may be quiet before the worker draws on its own: a frame and a half of the
 * display. At a fixed 24 ms a 240 Hz display showed the passage standing still through every
 * page task of 13-23 ms (five frames), and the returns are full of those.
 * @param {number} frameMs the display's frame (the shortest gap seen between the worker's frames)
 * @returns {number} ms
 */
export function gateWorkerStallMs(frameMs) {
    if (!(frameMs > 0) || !Number.isFinite(frameMs)) return GATE_WORKER_STALL_MS;
    return Math.min(GATE_WORKER_STALL_MS, Math.max(GATE_WORKER_STALL_FLOOR_MS, frameMs * 1.5));
}

/**
 * @param {object} host
 * @param {() => number} host.now  the worker's clock (ms)
 * @param {(callback: () => void) => unknown} host.requestFrame  the worker's frame callback
 * @param {() => object} host.makeCanvas  a fresh 2D-capable canvas (an OffscreenCanvas in the worker)
 */
export function createPortalGateWorkerCore({ now, requestFrame, makeCanvas }) {
    // portal-gate.js makes its sprites through document.createElement('canvas').
    const documentShim = { createElement: () => makeCanvas() };
    const runs = new Map();
    let latest = null;
    let looping = false;
    // The display's frame, read off the worker's own frame callbacks.
    let frameMs = Infinity;
    let lastLoopAt = null;

    const sizeCanvas = (run) => {
        run.canvas.width = Math.max(1, Math.floor(run.width * run.dpr));
        run.canvas.height = Math.max(1, Math.floor(run.height * run.dpr));
    };

    const draw = (run, at) => {
        if (!run.frame || !run.ctx) return;
        // The passage's clock is the worker's: real time, unbroken by the page's stalls.
        run.time += Math.max(0, Math.min(100, at - run.lastDrawAt)) / 1000;
        run.lastDrawAt = at;
        const travel = advancePortalTravel(run.travelState, at, run.frame.speed ?? 1);
        run.ctx.setTransform(1, 0, 0, 1, 0, 0);
        run.ctx.clearRect(0, 0, run.canvas.width, run.canvas.height);
        drawPortalGate(run.ctx, run.gate, {
            ...run.frame,
            width: run.width,
            height: run.height,
            dpr: run.dpr,
            travel,
            time: run.time,
        });
    };

    const loop = () => {
        looping = false;
        const run = latest;
        if (!run) {
            lastLoopAt = null; // the frames stop here: the next gap is not a frame
            return;
        }
        const at = now();
        if (lastLoopAt !== null && at - lastLoopAt >= MIN_FRAME_MS) frameMs = Math.min(frameMs, at - lastLoopAt);
        lastLoopAt = at;
        if (at - run.lastPostAt > gateWorkerStallMs(frameMs)) draw(run, at);
        looping = true;
        requestFrame(loop);
    };

    const release = (run) => {
        // Give the full-screen backing back now, not at a later GC inside the next hold.
        run.canvas.width = 1;
        run.canvas.height = 1;
        runs.delete(run.id);
        if (latest === run) latest = null;
    };

    const handle = (message = {}) => {
        if (message.type === 'warm') {
            createPortalGate({
                qualityPreset: message.qualityPreset,
                look: { world: '#ffffff', ...message.look },
                documentRef: documentShim,
            });
            return;
        }
        if (message.type === 'start') {
            let ctx = null;
            try {
                ctx = message.canvas?.getContext?.('2d') || null;
            } catch {
                ctx = null;
            }
            const at = now();
            const run = {
                id: message.id,
                canvas: message.canvas,
                ctx,
                gate: createPortalGate({
                    qualityPreset: message.qualityPreset,
                    palette: message.palette,
                    look: message.look,
                    documentRef: documentShim,
                }),
                width: message.width || 1,
                height: message.height || 1,
                dpr: message.dpr || 1,
                flash: message.flash ?? 1,
                frame: null,
                time: 0,
                lastDrawAt: at,
                lastPostAt: at,
                travelState: { travel: 0, lastTravelAt: null },
            };
            if (run.canvas) sizeCanvas(run);
            runs.set(run.id, run);
            latest = run;
            if (!looping) {
                looping = true;
                requestFrame(loop);
            }
            return;
        }
        const run = runs.get(message.id);
        if (!run) return;
        if (message.type === 'frame') {
            run.frame = message.frame || null;
            run.lastPostAt = now();
            draw(run, run.lastPostAt);
        } else if (message.type === 'resize') {
            run.width = message.width || run.width;
            run.height = message.height || run.height;
            run.dpr = message.dpr || run.dpr;
            sizeCanvas(run);
            draw(run, now());
        } else if (message.type === 'stop') {
            release(run);
        }
    };

    return {
        handle, runs, get latest() { return latest; }, get stallMs() { return gateWorkerStallMs(frameMs); },
    };
}
