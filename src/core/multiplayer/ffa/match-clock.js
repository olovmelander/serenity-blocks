// @ts-check

import { sessionTimeMs } from '../../network/session-time.js';

// One clock for the whole match. A new match resets it at GO. A survivor
// round or a change of authority keeps the time already played.
/** @type {WeakMap<object, {start: number, at: number}>} */
const clocks = new WeakMap();

/** @param {Record<string, any>} game */
export function startMatchClock(game) {
    game.matchStartTime = Date.now();
    clocks.set(game, { start: game.matchStartTime, at: sessionTimeMs() });
}

/** @param {Record<string, any>} game */
export function elapsedMatchMs(game) {
    const clock = clocks.get(game);
    if (!clock || clock.start !== game.matchStartTime) {
        // A legacy state can have only the wall-clock start.
        return Math.max(0, Date.now() - game.matchStartTime);
    }
    return Math.max(0, Math.floor(sessionTimeMs() - clock.at));
}

/**
 * Keep the two existing header fields on one clock, even after a local
 * correction. Their difference gives the age at capture on any machine.
 * @param {Record<string, any>} game
 */
export function captureMatchClock(game) {
    const sentAt = Date.now();
    const matchStartTime = clocks.has(game) ? sentAt - elapsedMatchMs(game) : game.matchStartTime;
    return { sentAt, matchStartTime };
}

/** @param {Record<string, any>} game @param {Record<string, any>} state */
export function restoreMatchClock(game, state) {
    const { sentAt, matchStartTime } = state;
    if (!Number.isSafeInteger(matchStartTime)) return;
    if (sentAt == null) {
        if (!clocks.has(game)) game.matchStartTime = matchStartTime;
        return;
    }
    if (!Number.isSafeInteger(sentAt)) return;
    const elapsed = sentAt - matchStartTime;
    if (!Number.isSafeInteger(elapsed) || elapsed < 0) return;
    // A transfer can spend several seconds in flight. Never rewind a
    // running match on receipt. A late joiner still learns its age.
    if (clocks.has(game) && elapsedMatchMs(game) >= elapsed) return;
    game.matchStartTime = matchStartTime;
    clocks.set(game, { start: matchStartTime, at: sessionTimeMs() - elapsed });
}
