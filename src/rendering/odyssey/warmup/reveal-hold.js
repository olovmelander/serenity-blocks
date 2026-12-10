/**
 * The compiles the Odyssey map leaves for after its reveal wait for the loading cover to be gone.
 *
 * The map goes live under the cover, which then fades over it for 0.8 s. The shaders left for
 * after the reveal (the continuous world, when the map opens where it is not drawn) used to start
 * compiling at that same moment: three's compile works in turns of 8 ms or more with one frame
 * between them, so for the whole fade the map presented a frame every 12-30 ms instead of every
 * 4 (measured at 240 Hz, 2026-12-10: 38-51 frames in the 0.87 s, 15-20 gaps over 20 ms, the worst
 * 63-92 ms; with that compile out of the fade, 190-197 frames and 2 gaps).
 *
 * The hold is opened by whoever knows the cover has gone (the mode calls the controller's
 * startDeferredBackgroundLoading() then), and opens by itself after `maxMs`, so a map shown
 * without a cover, or a caller that never reports, cannot strand the compiles.
 *
 * @param {object} [options]
 * @param {number} [options.maxMs=2500] the longest the hold lasts once begun
 * @param {Function} [options.setTimer=setTimeout]
 * @param {Function} [options.clearTimer=clearTimeout]
 * @returns {{
 *   readonly settled: boolean,
 *   begin: () => void,
 *   settle: () => void,
 *   wait: () => Promise<boolean>,
 *   dispose: () => void,
 * }}
 */
export function createRevealHold({ maxMs = 2500, setTimer = setTimeout, clearTimer = clearTimeout } = {}) {
    let settled = false;
    let disposed = false;
    let timer = null;
    const waiters = [];
    const stopTimer = () => {
        if (timer === null) return;
        clearTimer(timer);
        timer = null;
    };
    const finish = (opened) => {
        stopTimer();
        waiters.splice(0).forEach((resolve) => resolve(opened));
    };
    const settle = () => {
        if (settled || disposed) return;
        settled = true;
        finish(true);
    };
    return {
        get settled() { return settled; },
        /** Start the limit: from here the hold opens within `maxMs` whatever happens. */
        begin() {
            if (settled || disposed || timer !== null) return;
            timer = setTimer(() => {
                timer = null;
                settle();
            }, maxMs);
        },
        settle,
        /** @returns {Promise<boolean>} true once the hold has opened, false if it was disposed first */
        wait() {
            if (settled) return Promise.resolve(true);
            if (disposed) return Promise.resolve(false);
            return new Promise((resolve) => { waiters.push(resolve); });
        },
        /** The board is going away: nothing waits any longer, and nothing is started. */
        dispose() {
            if (disposed) return;
            disposed = true;
            finish(false);
        },
    };
}
