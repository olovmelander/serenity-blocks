// @ts-check
/**
 * Milliseconds on this device's monotonic clock. Only compare two readings
 * from this process. Local liveness and election deadlines share this
 * clock. Wire timestamps use their own epoch and must never be compared
 * with these local deadlines.
 */
export function sessionTimeMs() {
    return performance.now();
}

// A peer measures its own echo. Keep the existing integer epoch on the
// wire, but advance it from the page's fixed origin for both readings.
export function pingTimestampMs() {
    return Math.floor(performance.timeOrigin + sessionTimeMs());
}

/**
 * A stalled lobby can wake with both GO and the silence checks overdue.
 * GO may run first, so sample the phase on both sides of the gap.
 *
 * Return the earliest contact eligible for two seconds of catch-up, or
 * null for the ordinary timeout. Between back-to-back stalls, only seats
 * that spoke on the previous wakeup get another chance.
 * @param {{ _matchStarting?: boolean, gamePhase?: string, loopRunning?: boolean,
 *     unifiedLoop?: {isRunning?: boolean, lastTime?: number} }} game
 * @param {number} intervalMs Normal period between liveness checks.
 */
export function createMatchLoadGrace(game, intervalMs) {
    const graceMs = 2000;
    const loading = () => game.gamePhase === 'waiting' || game._matchStarting === true;
    let wasLoading = loading();
    let last = sessionTimeMs();
    let since = -Infinity;
    let until = -Infinity;
    let wakeStart = -Infinity;
    let lastRenderStall = -Infinity;
    return () => {
        const now = sessionTimeMs();
        const isLoading = loading();
        // A draw can beat the first overdue check and clear the render
        // stall signal. If the next check also stalls during catch-up,
        // keep the same per-seat requirement for renewed contact.
        const catchingUp = last < until;
        if ((wasLoading || isLoading || catchingUp) && now - last >= graceMs) {
            since = catchingUp ? wakeStart : -Infinity;
            // A queued packet can run before the first overdue check. Count
            // the preceding pulse interval too, never the entire stalled gap.
            wakeStart = now - intervalMs;
            until = now + graceMs;
        }
        // A full pulse without a new frame can precede a blocked first
        // draw, even just after GO. Remember this for two seconds in case
        // a few frames get through. Only evidence from BEFORE the gap
        // qualifies, and only if a pulse is itself overdue.
        const loop = game.unifiedLoop;
        if (game.loopRunning !== true || loop?.isRunning !== true) {
            lastRenderStall = -Infinity;
        } else if (typeof loop.lastTime === 'number' && (loop.lastTime <= last || now - loop.lastTime >= graceMs)) {
            lastRenderStall = now;
        }
        wasLoading = isLoading || now - lastRenderStall <= graceMs;
        last = now;
        return now < until ? since : null;
    };
}
