// @ts-check
/**
 * Milliseconds on this device's monotonic clock. Only compare two readings
 * from this process. Wire timestamps and transport liveness use their own
 * epoch and must never be compared with these local deadlines.
 */
export function sessionTimeMs() {
    return performance.now();
}
