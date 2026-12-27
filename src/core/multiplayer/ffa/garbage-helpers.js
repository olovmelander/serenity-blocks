// @ts-check

/**
 * Pure garbage-queue helpers extracted from ffa-p2p-game-state.js (plan §6A.2,
 * the first slice of the future ffa/garbage-system.js). No instance state — safe
 * to import in node tests. The stateful garbage insertion/counter/prediction
 * methods remain in the class until they can be moved with dependency injection.
 */

/**
 * Stable dedup key for a garbage burst entry: `attackId:lineIndex`. Falls back to
 * `seq<attackSeq>` then `a` when no attackId, and lineIndex 0 when absent. Used by
 * the peer's idempotent-adopt set so a host snapshot cannot re-add a burst the peer
 * already predict-consumed.
 * @param {{ attackId?: string|number, attackSeq?: number|null, lineIndex?: number|null }|null|undefined} e
 * @returns {string}
 */
export function garbageBurstKey(e) {
    const id = e && (e.attackId || (e.attackSeq != null ? `seq${e.attackSeq}` : 'a'));
    return `${id}:${e && e.lineIndex != null ? e.lineIndex : 0}`;
}

/**
 * DRAIN-ALL (match local): consume EVERY pending line-burst from the queue in one
 * go and return them as a single combined array. `dequeueLineBurst()` takes the first
 * rows wherever they wait (blind entries wait for placed pieces instead, blind.js), so
 * this takes every row and leaves the blind entries; it can never loop forever (guarded
 * at 64 bursts).
 * @param {{ dequeueLineBurst: () => Array<any>|null|undefined }} garbageQueue
 * @returns {Array<any>}
 */
export function drainAllLineBursts(garbageQueue) {
    const all = [];
    let guard = 0;
    let burst = garbageQueue.dequeueLineBurst();
    while (burst && burst.length > 0 && guard++ < 64) {
        for (const e of burst) all.push(e);
        burst = garbageQueue.dequeueLineBurst();
    }
    return all;
}

/**
 * Cancel up to `count` incoming garbage lines, oldest first. Blind attacks are not lines:
 * they stay queued, and no longer stop the cancel (a blind at the head blocked it, so a
 * counter in Blind mode cancelled nothing).
 * @param {{ entries: Array<{ type?: string }> }} garbageQueue
 * @param {number} count
 * @param {(entry: any) => void} [onCancel] peer can remember the consumed row
 * @returns {number} the lines cancelled
 */
export function cancelIncomingLines(garbageQueue, count, onCancel) {
    let removed = 0;
    garbageQueue.entries = garbageQueue.entries.filter((entry) => {
        if (removed >= count || entry?.type !== 'line') return true;
        onCancel?.(entry);
        removed += 1;
        return false;
    });
    return removed;
}
