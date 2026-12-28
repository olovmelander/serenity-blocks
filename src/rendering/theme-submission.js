// @ts-check

// A hidden WebGPU canvas may keep accepting full frames even while the GPU
// falls seconds behind. A later synchronous WebGL request (e.g. at lobby
// entry) waits behind all that work. Normally keep one drawing and one
// queued. At a quarter second of backlog let each frame finish before
// adding more. Separate thresholds avoid toggling on a busy device.
const pendingByQueue = new WeakMap();
const MAX_PENDING_FRAMES = 2;
const BACKLOG_MS = 250;
const RECOVERED_MS = 80;

/** @param {{onSubmittedWorkDone: () => Promise<void>}} queue */
function observeQueue(queue) {
    const state = { pending: 0, scheduled: false, limit: MAX_PENDING_FRAMES };
    const release = () => { state.pending -= 1; };
    const afterDraw = () => {
        state.scheduled = false;
        const submitted = performance.now();
        try {
            queue.onSubmittedWorkDone().then(() => {
                release();
                const elapsed = performance.now() - submitted;
                if (elapsed >= BACKLOG_MS) state.limit = 1;
                else if (elapsed <= RECOVERED_MS) state.limit = MAX_PENDING_FRAMES;
            }, release);
        } catch {
            // Device retirement can race the last draw.
            release();
        }
    };
    return () => {
        if (state.scheduled) return true;
        if (state.pending >= state.limit) return false;
        state.scheduled = true;
        state.pending += 1;
        // The theme submits its passes synchronously after shouldRenderFrame.
        // Fence the whole draw once, even if it checks the gate twice.
        queueMicrotask(afterDraw);
        return true;
    };
}

/** @param {{backend?: {device?: {queue?: {onSubmittedWorkDone: () => Promise<void>}}}}} renderer */
export function canSubmitThemeFrame(renderer) {
    const queue = renderer?.backend?.device?.queue;
    if (typeof queue?.onSubmittedWorkDone !== 'function') return true;
    let admit = pendingByQueue.get(queue);
    if (!admit) {
        admit = observeQueue(queue);
        pendingByQueue.set(queue, admit);
    }
    return admit();
}
