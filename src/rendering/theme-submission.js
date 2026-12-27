// @ts-check

// A hidden WebGPU canvas may keep accepting full frames even while the GPU
// falls seconds behind. A later synchronous WebGL request (e.g. at lobby
// entry) waits behind all that work. Keep one drawing and one queued.
const pendingByQueue = new WeakMap();
const MAX_PENDING_FRAMES = 2;

/** @param {{onSubmittedWorkDone: () => Promise<void>}} queue */
function observeQueue(queue) {
    const state = { pending: 0, scheduled: false };
    const complete = () => { state.pending -= 1; };
    const afterDraw = () => {
        state.scheduled = false;
        try {
            queue.onSubmittedWorkDone().then(complete, complete);
        } catch {
            // Device retirement can race the last draw.
            complete();
        }
    };
    return () => {
        if (state.scheduled) return true;
        if (state.pending >= MAX_PENDING_FRAMES) return false;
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
