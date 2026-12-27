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

/**
 * WebGL startup can block both windows longer than the lobby timeout.
 * The first overdue timer can run before queued packets. Give the
 * countdown one chance to exchange fresh pings, even when the first
 * timer after resuming is immediately followed by another.
 * @param {{ _matchStarting?: boolean }} game
 */
export function createMatchLoadGrace(game) {
    const graceMs = 2000; // Two session pulses, once per countdown.
    let last = sessionTimeMs();
    /** @type {number|null} */
    let until = null;
    return () => {
        const now = sessionTimeMs();
        const stalled = now - last >= graceMs;
        last = now;
        if (!game._matchStarting) {
            until = null;
            return false;
        }
        if (stalled && until == null) until = now + graceMs;
        return until != null && now < until;
    };
}
