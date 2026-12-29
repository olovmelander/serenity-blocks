// @ts-check

import { MessageTypes } from '../../network/message-types.js';
import { sessionTimeMs } from '../../network/session-time.js';
import { inputPlacement } from './input-defer.js';

// Two ordinary snapshot intervals plus a little slack. A prompt ACK or a
// synchronous move and drop needs no extra packet. Never delay the input.
const PENDING_MS = 80;
const MAX_COMMANDS = 6;

// The wire timestamp belongs to the wall clock. Keep elapsed time local,
// with the same lifetime as the command and no extra network fields.
const dropTimes = new WeakMap();

/** @param {object} input */
export function rememberDropTime(input) {
    dropTimes.set(input, sessionTimeMs());
}

/** @param {any} game */
function playing(game) {
    return game._peerLocalSimEnabled && !game._fixedTickEnabled && !game._disposed
        && game.gamePhase === 'playing' && !game._pendingRoundStart;
}

/**
 * A retransmission can hold the final move AND the following drop until
 * after gravity locks the piece. Race a short suffix of unacknowledged
 * commands only after the reliable batch was sent. Older hosts ignore
 * batches without an inputs array. No new timers or replay history.
 * @param {any} game
 * @param {any} drop
 */
export function sendDropHint(game, drop) {
    if (drop?.type !== 'drop' || drop.data?.type !== 'hard' || !playing(game)
        || game.isHost || game.isSpectator || game._ffaInputRecoveryStaged
        || game.resyncInputFrozen || game.pendingInboundResyncApply
        || !game._joinHandshakeNonce || !game.network.sendUnreliableNoDelay) return;
    const history = game.inputHistory;
    const { placement } = drop.data;
    if (!Number.isSafeInteger(placement) || history?.at(-1) !== drop
        || drop.timestamp - history[0].timestamp < PENDING_MS) return;

    const { network } = game;
    try {
        const hint = buildDropHint(game, drop);
        network.sendUnreliableNoDelay(network.hostSteamId, MessageTypes.GAME_INPUT_BATCH, hint);
    } catch {
        game._recordNetEvent?.('input_drop_hint_failed');
    }
}

/** @param {any} game @param {any} drop */
function buildDropHint(game, drop) {
    const { inputHistory: history } = game;
    const { placement } = drop.data;
    // Keep the envelope below Steam's 1200-byte unreliable limit. Only
    // these scalar fields belong on the wire, never arbitrary options.
    const dropHint = [];
    for (let i = history.length - 1; i >= 0 && dropHint.length < MAX_COMMANDS; i--) {
        const {
            seq, type, data, timestamp, tick, simTick,
        } = history[i];
        if (seq !== drop.seq - dropHint.length || data?.placement !== placement
            || (type === 'drop' && data.type === 'hard' && dropHint.length)) break;
        dropHint.push([seq, type, type === 'drop' ? data.type : data.direction, timestamp, tick, simTick]);
    }
    return {
        dropHint: dropHint.reverse(),
        placement,
        roundGeneration: game.roundGeneration,
        migrationEpoch: game.migrationEpoch,
        handshakeNonce: game._joinHandshakeNonce,
        life: game.getLocalPlayer()?._respawnSeq ?? 0,
    };
}

/** A just-sent hard drop and its reliable replay can both be stuck behind
 * the same loss. Reuse the short, single-placement suffix on fast READY.
 * @param {any} game @param {number} fence
 */
export function recoveryDropHint(game, fence) {
    const drop = game.inputHistory?.at(-1);
    if (!game._joinHandshakeNonce || drop?.seq !== fence || drop.type !== 'drop'
        || drop.data?.type !== 'hard' || !Number.isSafeInteger(drop.data.placement)) return undefined;
    const sentAt = dropTimes.get(drop);
    if (sentAt === undefined || sessionTimeMs() - sentAt > PENDING_MS) return undefined;
    return buildDropHint(game, drop);
}

/**
 * Only the live piece can use the shortcut. A late, partial or out-of-life
 * copy must never reserve a future placement or start a recovery.
 * @param {any} game
 * @param {string} steamId
 * @param {any} player
 * @param {any} packet
 * @param {any} [ready] Accepted host barrier, supplied only by the READY handler.
 */
export function readDropHint(game, steamId, player, packet, ready) {
    const { dropHint, placement, handshakeNonce } = packet;
    const state = player.gameState;
    if (!playing(game) || !player.isAlive || player.isDisconnected
        || !state?.currentPiece || state.isProcessingPhysics
        || game.hostResyncInputBarriers?.get(steamId) !== ready
        || !handshakeNonce || game._joinNonceByPeer?.get(steamId) !== handshakeNonce
        || packet.roundGeneration !== game.roundGeneration
        || packet.migrationEpoch !== game.migrationEpoch
        || packet.life !== (player._respawnSeq ?? 0)
        || !Number.isSafeInteger(placement) || placement !== inputPlacement(state)
        || !Array.isArray(dropHint) || !dropHint.length || dropHint.length > MAX_COMMANDS) return null;

    if (ready && (dropHint.at(-1)?.[0] !== ready.inputFence || player.lastInputSeq >= ready.inputFence)) return null;
    const inputs = [];
    for (const command of dropHint) {
        if (!Array.isArray(command) || command.length !== 6) return null;
        const [seq, type, value, timestamp, tick, simTick] = command;
        if (!Number.isSafeInteger(seq) || seq < 1 || (inputs.length && seq !== inputs.at(-1).seq + 1)
            || !Number.isSafeInteger(timestamp) || !Number.isSafeInteger(tick) || !Number.isSafeInteger(simTick)
            || (type === 'drop' && value === 'hard') !== (inputs.length === dropHint.length - 1)) return null;
        const data = type === 'drop' ? { type: value, placement } : { direction: value, placement };
        inputs.push({
            seq, type, data, timestamp, tick, simTick,
        });
    }
    return inputs;
}
