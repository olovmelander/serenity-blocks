// @ts-check

import { PROTOCOL_V1 } from '../../network/protocol-version.js';
import { sessionTimeMs } from '../../network/session-time.js';
import { MAX_LOBBY_PLAYERS } from './host-match-config.js';

// The transport can accept every packet while the host's actual uplink is
// falling seconds behind. Echo the last applied sequence on the existing
// one-second pulse. Both ends of the age measurement use the host's clock.
const HISTORY = 256; // Over eight seconds at 30 broadcasts/s.
const FRESH_MS = 1500;
const EXPIRE_MS = 3100;
// A round trip plus a missed board can exceed 500 ms on a healthy
// high-latency connection. Leave headroom before pacing the room.
const BROAD_DELAY_MS = 600;
const SEVERE_DELAY_MS = 1000;
const PULSE_MS = 500; // Group replies from the same guest ping cycle.
const REPAIR_PEERS = 3;
const REPAIR_WINDOW_MS = 1000; // One guest ping interval.
// Cadence levels allow all, three, one or zero intermediate updates per
// keyframe interval. A short full pause drains the queue before easing off.
const HOLD_MS = [0, 5000, 10000, 1500];
// On the last step back to full speed, allow the keyframe and five
// intermediate updates. Anchor the slots to the actual keyframe.
const RECOVERY_SLOTS = 6;

/** @param {Record<string, any>} game */
function enabled(game) {
    return game.gamePhase === 'playing' && game.players?.size >= 4
        && game._peerLocalSimEnabled && !game._fixedTickEnabled;
}

/** @param {Record<string, any>} game */
export function snapshotReceipt(game) {
    if (!enabled(game) || game.isSpectator || !game.snapshotSeq) return undefined;
    return { seenSnapshot: game.snapshotSeq, viewEpoch: game.migrationEpoch || 0 };
}

/** @param {Record<string, any>} game */
function createWindow(game) {
    return {
        round: game.roundGeneration,
        epoch: game.migrationEpoch || 0,
        nonce: game.network.matchNonce,
        seats: game.players.size,
        history: new Float64Array(2 * HISTORY),
        /** @type {WeakMap<object, {seq: number, at: number, age: number, rising: boolean}>} */
        receipts: new WeakMap(),
        level: 0,
        repairUntil: 0,
        drainUntil: 0,
        wrappedUntil: 0,
        recoveryUntil: 0,
        previousAge: 0,
        moderateAt: -Infinity,
        nextSample: 0,
        expire: 0,
        release: 0,
        last: -Infinity,
    };
}

/** @typedef {ReturnType<typeof createWindow>} PressureWindow */
/** @type {WeakMap<object, PressureWindow>} */
const windows = new WeakMap();

/** @param {Record<string, any>} game */
function currentWindow(game) {
    const state = windows.get(game);
    if (state && state.round === game.roundGeneration && state.epoch === (game.migrationEpoch || 0)
        && state.nonce === game.network.matchNonce && state.seats === game.players.size) return state;
    return undefined;
}

/**
 * @param {Record<string, any>} game
 * @param {number} required
 */
function preparingRepairs(game, required) {
    const barriers = game.hostResyncInputBarriers;
    if (!barriers || barriers.size < required) return false;
    let count = 0;
    for (const [id, barrier] of barriers) {
        if (barrier.status !== 'prepare' || barrier.roundGeneration !== game.roundGeneration) continue;
        const seat = game.players.get(id);
        if (!seat || seat.isDisconnected) continue;
        count += 1;
        if (count === required) return true;
    }
    return false;
}

/**
 * Recheck the moderate threshold using only reports from the current pulse.
 * A previous slowdown is not evidence that the room still needs a drain.
 * @param {Record<string, any>} game
 * @param {PressureWindow} state
 * @param {number} now
 */
function hasFreshRoomDelay(game, state, now) {
    let delayed = 0;
    let stalled = 0;
    for (const seat of game.players.values()) {
        const sample = state.receipts.get(seat);
        if (!sample || seat.isDisconnected || now - sample.at >= PULSE_MS) continue;
        if (sample.age >= BROAD_DELAY_MS) delayed += 1;
        if (sample.age >= 750) stalled += 1;
    }
    return delayed >= 5 && stalled >= 4;
}

/**
 * Another repair is waiting while the previous reply is still in
 * flight. Only count live input barriers, never a download or old retry.
 * @param {Record<string, any>} game
 * @param {PressureWindow} state
 * @param {number} now
 */
function overlappingRepairs(game, state, now) {
    const barriers = game.hostResyncInputBarriers;
    if (!game.resyncTransfers?.size || !barriers || barriers.size < 2
        || game.network.getNegotiatedProtocolVersion?.() !== PROTOCOL_V1
        || !preparingRepairs(game, 1)) return false;
    for (const { steamId, inputBarrier, boardOnly } of game.resyncTransfers.values()) {
        const barrier = barriers.get(steamId);
        if (!inputBarrier || barrier?.status !== 'requirement'
            || barrier.roundGeneration !== game.roundGeneration
            || inputBarrier.roundGeneration !== game.roundGeneration
            || inputBarrier.requestId !== barrier.requestId) continue;
        const seat = game.players.get(steamId);
        if (!seat || seat.isDisconnected || !Number.isFinite(barrier.readyAt)
            || barrier.readyAt > now || now - barrier.readyAt >= REPAIR_WINDOW_MS) continue;
        if (preparingRepairs(game, 2)) return true;
        // A whole-roster correction forces another reliable keyframe on ACK.
        // Leave room for it and the new reply if the old transfer has already
        // spanned a keyframe interval and a fresh majority is still behind.
        if (boardOnly === false && now - barrier.readyAt >= game.network.fullSnapshotIntervalMs
            && hasFreshRoomDelay(game, state, now)) return true;
    }
    return false;
}

/**
 * @param {Record<string, any>} game
 * @param {PressureWindow} state
 * @param {number[]} ages Fresh delays in descending order.
 * @param {number} now
 */
function needsFourPlayerDrain(game, state, ages, now) {
    // When the third guest misses this pulse, require concurrent repairs
    // and two slow reports, including at least one full second of delay.
    if (ages.length === 2) {
        if (ages[0] < SEVERE_DELAY_MS || ages[1] < 750) return false;
        // Count only the peers actually waiting for those repairs. A
        // different guest may also be late for reasons local to its link.
        const barriers = game.hostResyncInputBarriers;
        if (barriers?.size !== 2 || !preparingRepairs(game, 2)) return false;
        for (const id of barriers.keys()) {
            const sample = state.receipts.get(game.players.get(id));
            if (!sample || now - sample.at >= PULSE_MS) return false;
        }
        return true;
    }
    // With one repair, require both other guests to report severe delay.
    // The guest awaiting repair must not have advanced since the request.
    if (ages[1] < SEVERE_DELAY_MS || ages[2] < BROAD_DELAY_MS
        || game.hostResyncInputBarriers?.size !== 1 || !preparingRepairs(game, 1)) return false;
    for (const [id, seat] of game.players) {
        if (id === game.localPlayerId) continue;
        const sample = state.receipts.get(seat);
        const barrier = game.hostResyncInputBarriers.get(id);
        if (!sample) return false;
        if (barrier) {
            if (!Number.isFinite(barrier.preparedAt) || sample.at >= barrier.preparedAt) return false;
        } else if (sample.age < SEVERE_DELAY_MS) return false;
    }
    return true;
}

/**
 * Both repairs can start after the last ping, leaving no new receipt to
 * trigger adjust() until the replies are already queued. Require fresh
 * delay from every guest and no newer receipt from either repair target.
 * @param {Record<string, any>} game
 * @param {PressureWindow} state
 * @param {number} now
 */
function pendingPairNeedsDrain(game, state, now) {
    const barriers = game.hostResyncInputBarriers;
    if (barriers?.size !== 2 || !preparingRepairs(game, 2)) return false;
    let latestRepairSeq = 0;
    let otherSeq = 0;
    for (const [id, seat] of game.players) {
        if (id === game.localPlayerId) continue;
        const sample = state.receipts.get(seat);
        if (seat.isDisconnected || !sample || sample.age < 750 || now - sample.at >= PULSE_MS) return false;
        const barrier = barriers.get(id);
        if (barrier) {
            if (!Number.isFinite(barrier.preparedAt) || barrier.preparedAt <= sample.at
                || barrier.preparedAt > now) return false;
            latestRepairSeq = Math.max(latestRepairSeq, sample.seq);
        } else {
            otherSeq = sample.seq;
        }
    }
    // Only the two targets will receive a repair. Keep updating the
    // third guest if their board is behind either target's.
    return otherSeq >= latestRepairSeq;
}

/**
 * Between pings, normal pacing can miss worsening delays. Look for an
 * incomplete pulse in a full room. Six guests must have reported delay,
 * with at least three falling another keyframe behind since their last ping.
 * @param {Record<string, any>} game
 * @param {PressureWindow} state
 * @param {number} now
 * @param {boolean} lastSlot
 */
function drainDuration(game, state, now, lastSlot) {
    const repairing = !state.level && preparingRepairs(game, 1);
    if (!repairing && !lastSlot && !state.level) return 0;
    let delayed = 0;
    let stalled = 0;
    let recent = 0;
    let rising = 0;
    let moderate = 0;
    for (const seat of game.players.values()) {
        const sample = state.receipts.get(seat);
        if (!sample || seat.isDisconnected || now - sample.at >= FRESH_MS) continue;
        if (sample.age >= 500) delayed += 1;
        if (sample.age >= 750 && now - sample.at < REPAIR_WINDOW_MS) stalled += 1;
        if (now - sample.at >= PULSE_MS) continue;
        recent += 1;
        if (sample.rising) rising += 1;
        if (sample.age >= 750 && sample.age < SEVERE_DELAY_MS) moderate += 1;
    }
    if (repairing && delayed >= 5 && stalled >= REPAIR_PEERS) return REPAIR_WINDOW_MS;
    if (delayed < 6 || rising < REPAIR_PEERS) return 0;
    // Three reports fall short of the usual majority. Wait until just
    // before the next keyframe in case more reports arrive in time.
    if (!state.level && lastSlot && recent === REPAIR_PEERS) return HOLD_MS[3];
    // Six delayed guests and a missing seventh can warrant an earlier
    // drain. Only cover the beginning of the existing moderate interval.
    if (state.level === 2 && recent === 6 && moderate === 6) {
        return state.moderateAt + HOLD_MS[3] - now;
    }
    return 0;
}

/**
 * Always require a majority. Sustained pacing for moderate delays also
 * needs an extra seat and, below 750 ms, a second elevated sample.
 * @param {Record<string, any>} game
 * @param {PressureWindow} state
 * @param {number[]} ages
 * @param {number} now
 */
function adjust(game, state, ages, now) {
    const required = Math.floor((state.seats - 1) / 2) + 1;
    if (ages.length < required) return;
    ages.sort((a, b) => b - a);
    const age = ages[required - 1];
    // Large v1 deltas can block reliable traffic when three copies share
    // an uplink. Keep the extra updates on fast links. Require two guests
    // a keyframe behind, and expire the budget if their reports stop.
    if (state.seats === 4 && age >= game.network.fullSnapshotIntervalMs) {
        state.wrappedUntil = now + EXPIRE_MS;
    }
    let level = 0;
    if (age >= SEVERE_DELAY_MS) level = 3;
    else if (ages[required] >= BROAD_DELAY_MS && age >= 750) level = 2;
    else if (ages[required] >= BROAD_DELAY_MS && state.previousAge >= 500) level = 1;
    if (now < state.nextSample) {
        // A fifth report can be missing just as several repairs need the
        // upload. Four fresh reports, three severe, can reserve space for
        // one ping interval without starting a sustained slowdown.
        if (!level && !state.level && state.seats === MAX_LOBBY_PLAYERS && now >= state.repairUntil
            && age >= 750 && ages[REPAIR_PEERS - 1] >= SEVERE_DELAY_MS && preparingRepairs(game, REPAIR_PEERS)) {
            state.repairUntil = now + REPAIR_WINDOW_MS;
        }
        // A four-player room cannot reach the usual four-report escalation.
        if (state.seats === 4 && !state.level && now >= state.drainUntil
            && needsFourPlayerDrain(game, state, ages, now)) {
            state.drainUntil = now + REPAIR_WINDOW_MS;
        }
        // Later replies in this pulse can reveal a sudden backlog. They
        // may escalate it but never count as a second moderate sample.
        if (ages.length < 4 || level < 2 || level <= state.level) return;
    } else {
        state.previousAge = age;
        state.nextSample = now + 750;
    }
    state.expire = now + EXPIRE_MS;

    // Drain bursts quickly, then reopen gradually to avoid repeatedly
    // saturating a link as soon as the first fresh boards arrive.
    if (level && level >= state.level) {
        if (level !== state.level) state.moderateAt = level === 2 ? now : -Infinity;
        state.level = level;
        state.release = now + HOLD_MS[level];
    } else if (state.level === 2 && level === 1) {
        // Sustained moderate delay still needs the wider spacing.
        state.release = now + HOLD_MS[2];
    } else if (state.level && now > state.release && (age < 500 || (state.level === 3 && age < 750))) {
        // In a full room the jump from one to three deltas per keyframe
        // multiplies the extra traffic across seven recipients. Stay at one
        // while a majority still trails by at least a keyframe interval.
        // Silent peers cannot hold it here: stale samples expire as usual.
        if (state.seats === MAX_LOBBY_PLAYERS && state.level === 2
            && age >= game.network.fullSnapshotIntervalMs) return;
        state.level -= 1;
        state.release = now + HOLD_MS[state.level];
        if (state.seats === MAX_LOBBY_PLAYERS) {
            // With seven recipients, reopening too quickly can refill the
            // queue before the next ping. After severe pressure allow a
            // second settling period at one delta per keyframe. Ease out
            // of moderate pressure for five seconds at the higher rate.
            if (state.level === 2) state.release += HOLD_MS[2];
            if (state.level === 0) state.recoveryUntil = now + HOLD_MS[1];
        }
    }
}

/**
 * @param {Record<string, any>} game
 * @param {string} id
 * @param {Record<string, any>} data
 */
export function recordSnapshotReceipt(game, id, data) {
    if (!enabled(game) || id === game.localPlayerId) return;
    const state = currentWindow(game);
    const seat = game.players.get(id);
    const seq = data.seenSnapshot;
    const previous = seat && state?.receipts.get(seat);
    if (!state || !seat || seat.isDisconnected || data.roundGeneration !== state.round
        || data.viewEpoch !== state.epoch || !Number.isSafeInteger(seq) || seq <= 0
        || seq <= (previous?.seq ?? 0)) return;
    const slot = 2 * (seq % HISTORY);
    if (state.history[slot] !== seq) return;
    const now = sessionTimeMs();
    // A quiet host can send just one board per pulse. The guest can be
    // fully caught up when its ping crosses that update. Only count delay
    // when at least two newer broadcasts have been offered.
    const age = game.snapshotSeq - seq >= 2 ? now - state.history[slot + 1] : 0;
    const rising = age >= 750 && previous !== undefined && previous.age >= 500 && now - previous.at < FRESH_MS
        && age - previous.age >= game.network.fullSnapshotIntervalMs;
    state.receipts.set(seat, {
        seq, at: now, age, rising,
    });
    const withinPulse = now < state.nextSample;
    if (withinPulse && (state.level === 3 || age < 750)) return;
    const fresh = withinPulse ? PULSE_MS : FRESH_MS;

    const ages = [];
    for (const player of game.players.values()) {
        const sample = state.receipts.get(player);
        if (sample && !player.isDisconnected && now - sample.at < fresh) ages.push(sample.age);
    }
    adjust(game, state, ages, now);
}

/** @param {Record<string, any>} game */
export function limitWrappedDeltas(game) {
    if (game.players?.size !== 4 || !enabled(game)) return false;
    const state = currentWindow(game);
    return Boolean(state && sessionTimeMs() < state.wrappedUntil);
}

/**
 * Only intermediate deltas may be held. The encoder still decides whether
 * a reliable keyframe is required, including roster changes and repairs.
 * @param {Record<string, any>} game
 */
export function shouldHoldDelta(game) {
    if (!enabled(game)) {
        windows.delete(game);
        return false;
    }
    let state = currentWindow(game);
    if (!state) {
        state = createWindow(game);
        windows.set(game, state);
    }
    const now = sessionTimeMs();
    if (now > state.expire) {
        state.level = 0;
        state.recoveryUntil = 0;
        state.previousAge = 0;
    }
    const { lastFullSnapshotAt, fullSnapshotIntervalMs: interval, lastKeyframeSnapshot } = game.network;
    const age = now - lastFullSnapshotAt;
    // Keep the keyframe and one intermediate board per interval during
    // a repair burst. A stronger response still takes precedence.
    const level = now < state.repairUntil ? Math.max(2, state.level) : state.level;
    if (!level && now >= state.drainUntil && state.seats === MAX_LOBBY_PLAYERS) {
        const lastSlot = Boolean(lastKeyframeSnapshot) && age < interval
            && age + 1000 / game.STATE_SYNC_RATE >= interval;
        const duration = drainDuration(game, state, now, lastSlot);
        if (duration) state.drainUntil = now + duration;
    }
    if (lastKeyframeSnapshot && age < interval) {
        if (now < state.drainUntil) return true;
        // Seven copies of a wrapped delta can queue ahead of every
        // repair. Reserve one pulse while the room is already paced.
        if (level === 2 && state.seats === MAX_LOBBY_PLAYERS && overlappingRepairs(game, state, now)) {
            state.drainUntil = now + REPAIR_WINDOW_MS;
            return true;
        }
        if (!level && state.seats === 4 && pendingPairNeedsDrain(game, state, now)) {
            state.drainUntil = now + REPAIR_WINDOW_MS;
            return true;
        }
        if (level) {
            const gap = level === 1 ? interval / 4 : interval / 2;
            if (level === 3 || Math.min(now - state.last, age) < gap) return true;
            // Wait for the first delta that would actually be sent. A late
            // seventh reply may complete the pulse before this slot.
            if (level === 2 && state.seats === MAX_LOBBY_PLAYERS && now - state.moderateAt < PULSE_MS) {
                const duration = drainDuration(game, state, now, false);
                if (duration) {
                    state.drainUntil = now + duration;
                    return true;
                }
            }
        } else if (now < state.recoveryUntil) {
            // At 30 Hz a fixed minimum gap would round up to two ticks,
            // still allowing only three deltas. Send once per slot instead.
            const slot = interval / RECOVERY_SLOTS;
            const lastAge = Math.max(0, state.last - lastFullSnapshotAt);
            if (Math.floor(age / slot) === Math.floor(lastAge / slot)) return true;
        }
    }
    state.last = now;
    const slot = 2 * (game.snapshotSeq % HISTORY);
    state.history[slot] = game.snapshotSeq;
    state.history[slot + 1] = now;
    return false;
}
