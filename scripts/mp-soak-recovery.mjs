// Playwright serializes this whole function into each page. The ordinary net
// log only retains host events. Observe peer events at the same call site
// without changing the log, the wire protocol or the input barrier.
export function observePeerRecovery() {
    const game = window.__getFfa();
    const record = game._recordNetEvent;
    const completed = [];
    const cancelled = [];
    let active = null;
    let partial = game.peerResyncInputBarrier ? 1 : 0;
    game._recordNetEvent = function recordNetEvent(type, data, ...rest) {
        if (type === 'resync_input_frozen') {
            if (active) partial++;
            active = { id: data.requestId, start: performance.now(), ready: null };
        } else if (active && data?.requestId === active.id) {
            if (type === 'resync_input_ready') {
                // A retry can produce another READY for the same freeze.
                active.ready ??= performance.now();
            } else if (type === 'resync_input_completed') {
                const ms = performance.now() - active.start;
                const wait = active.ready === null ? null : active.ready - active.start;
                completed.push({ ms, wait });
                active = null;
            } else if (type === 'resync_input_barrier_cancelled' && data.role === 'peer') {
                cancelled.push({ ms: performance.now() - active.start, reason: data.reason });
                active = null;
            }
        }
        return record.call(this, type, data, ...rest);
    };
    window.__mpSoak.recovery = () => ({
        completed, cancelled, partial, pendingMs: active ? performance.now() - active.start : null,
    });
}
