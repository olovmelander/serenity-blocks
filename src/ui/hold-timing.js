import { startDas } from '../core/das.js';

/** Timestamp only live device edges. Fixed input and replays own their own clocks. */
export function beginHold(state, pressedAt = performance.now()) {
    startDas(state);
    state.pressedAt = pressedAt;
}

/**
 * The simulation step may include a stall that ended before the press.
 * Limit the first advance of this particular key or button to its age.
 * Once the clocks meet, use simulation time alone, including catch-up.
 */
export function holdDelta(state, delta) {
    if (!state.active || state.pressedAt == null) return delta;
    const age = Math.max(0, performance.now() - state.pressedAt);
    state.pressedAt = null;
    return Math.min(age, delta);
}
