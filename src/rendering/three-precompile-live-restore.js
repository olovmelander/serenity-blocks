// @ts-check
/**
 * r188 saves and restores the live target, MRT, context and parent compilation itself.
 * Each object finishes synchronously before the scheduler can yield. Observe just the
 * last finish on this renderer so Odyssey can start another compile while the GPU works.
 * No global renderer patch, pipeline interception or per-object binding snapshots.
 *
 * The prologue's queue is complete just before its finish. Compare item identity so a
 * nested compile cannot advance the turn. Compute items have no finish hook. If one
 * comes last, takeCompileTurn falls back to waiting for the whole call to settle.
 * @param {any} renderer
 * @returns {?{ done: Promise<void>, dispose: () => void }}
 */
export function watchCompileDrain(renderer) {
    if (typeof renderer?._getPrecompilationState !== 'function'
        || typeof renderer._finishPreCompile !== 'function') return null;
    const finish = renderer._finishPreCompile;
    const previous = Object.getOwnPropertyDescriptor(renderer, '_finishPreCompile');
    if (previous ? !previous.configurable : !Object.isExtensible(renderer)) return null;

    let resolveDone;
    const done = new Promise((resolve) => { resolveDone = resolve; });
    let launched = false;
    let last = null;
    function observeFinish() {
        const state = this._precompilationState;
        const queue = this._compilationPromises;
        const result = finish.call(this);
        if (!state || state.previousPrecompilationState) return result;
        if (!launched && state.item === null && Array.isArray(queue)) {
            launched = true;
            last = queue.at(-1);
            if (queue.length === 0) resolveDone();
        } else if (last && state.item === last) {
            resolveDone();
        }
        return result;
    }
    Object.defineProperty(renderer, '_finishPreCompile', { configurable: true, value: observeFinish });
    return {
        done,
        dispose() {
            if (renderer._finishPreCompile !== observeFinish) return;
            if (previous) Object.defineProperty(renderer, '_finishPreCompile', previous);
            else delete renderer._finishPreCompile;
        },
    };
}
