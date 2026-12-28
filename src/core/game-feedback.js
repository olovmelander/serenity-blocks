// @ts-check

/** @param {unknown} error */
function warn(error) {
    console.warn('[Game] Presentation callback failed', error);
}

/**
 * Run one optional sound or visual effect outside the gameplay transaction.
 * Publish the result and commit gameplay changes before calling this.
 * @param {() => void | Promise<unknown>} play
 */
export function runFeedback(play) {
    try {
        const task = play();
        if (task && typeof task.catch === 'function') task.catch(warn);
    } catch (error) {
        warn(error);
    }
}
