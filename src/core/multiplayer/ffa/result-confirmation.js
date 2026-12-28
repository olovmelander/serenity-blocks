// @ts-check

import { HOST_GONE_IDLE_MS, HOST_SUSPECT_MS } from '../../network/host-migration.js';
import { MessageTypes } from '../../network/message-types.js';
import { sessionTimeMs } from '../../network/session-time.js';

/**
 * A host can still receive pings after losing its entire outbound link.
 * Before announcing a result, establish a fresh round trip with enough of
 * the other players that the remainder cannot elect a successor. Knocked
 * out players can vote in that election. Spectators cannot.
 *
 * The election needs strictly more than half of the remote seats. Freeze
 * this roster for both exchanges so silence cannot reduce the threshold.
 *
 * @param {Record<string, any>} game
 * @param {Record<string, any>} result
 * @param {(sent?: Record<string, any>) => void} publish
 */
export function confirmResult(game, result, publish) {
    const voters = new Set();
    game.players.forEach((player, id) => {
        if (id !== game.localPlayerId && !player.isDisconnected) voters.add(id);
    });
    // A lone peer cannot elect itself on silence in a duel.
    if (voters.size < 2 || !game.network.sessionProtocolVersion || game.gamePhase !== 'playing') {
        publish();
        return;
    }
    const now = sessionTimeMs();
    game._resultConfirmation = {
        roundGeneration: game.roundGeneration,
        migrationEpoch: game.migrationEpoch || 0,
        nonce: game.network.matchNonce,
        voters,
        required: Math.ceil(voters.size / 2),
        replies: new Set(),
        until: now + HOST_GONE_IDLE_MS,
        expires: now,
        retryAt: now,
        delivering: false,
        result,
        publish,
    };
    retryResultCheck(game, now);
}

/** @param {Record<string, any>} game */
function currentCheck(game) {
    const check = game._resultConfirmation;
    if (!check) return null;
    if (game._disposed || !game.isHost || game.gamePhase !== 'playing'
        || game.roundGeneration !== check.roundGeneration
        || (game.migrationEpoch || 0) !== check.migrationEpoch
        || game.network.matchNonce !== check.nonce) {
        game._resultConfirmation = null;
        return null;
    }
    return check;
}

/**
 * Retry on the existing session pulse. The partition detector owns its
 * longer recovery window. Start a fresh exchange after a reunion.
 * @param {Record<string, any>} game
 * @param {number} now
 * @returns {boolean} true if the host must leave without awarding a result
 */
export function retryResultCheck(game, now) {
    const check = currentCheck(game);
    if (!check) return false;
    if (game._hostPartition) {
        check.expires = now;
        check.retryAt = now;
        check.until = now + HOST_GONE_IDLE_MS;
        return false;
    }
    if (now >= check.until) return true;
    if (now < check.retryAt) return false;
    if (now >= check.expires) beginExchange(game, check, now);
    check.retryAt = now + HOST_SUSPECT_MS / 2;
    for (const id of check.voters) {
        if (check.replies.has(id) || !game.players.has(id) || game.players.get(id).isDisconnected) continue;
        if (check.delivering) {
            game.network.sendP2PMessage(id, MessageTypes.GAME_MATCH_END, {
                ...check.result, confirmationId: check.id,
            });
        } else {
            game.network.sendP2PMessage(id, MessageTypes.GAME_RESULT_CHECK, {
                id: check.id, roundGeneration: check.roundGeneration, migrationEpoch: check.migrationEpoch,
            });
        }
    }
    return false;
}

/**
 * A fresh id fences off delayed replies, including those from the other
 * exchange in this same round. Replies expire before an election can start.
 * @param {Record<string, any>} game
 * @param {Record<string, any>} check
 * @param {number} now
 */
function beginExchange(game, check, now) {
    game._resultCheckId = (game._resultCheckId || 0) + 1;
    check.id = game._resultCheckId;
    check.replies.clear();
    check.expires = now + HOST_SUSPECT_MS;
}

/**
 * No vote on who won. Only attest to the current host and round.
 * @param {Record<string, any>} game
 * @param {{from: string, data?: Record<string, any>}} msg
 */
export function answerResultCheck(game, { from, data }) {
    if (!data || game.isHost || game.isSpectator || game._disposed || !game.handshakeComplete
        || from !== game.network.hostSteamId || game.gamePhase !== 'playing'
        || game.hostMigration.isElectionInProgress || data.roundGeneration !== game.roundGeneration
        || data.migrationEpoch !== (game.migrationEpoch || 0)
        || !Number.isSafeInteger(data.id) || data.id < 1) return;
    game.network.sendP2PMessage(from, MessageTypes.GAME_RESULT_ACK, {
        id: data.id, roundGeneration: data.roundGeneration, migrationEpoch: data.migrationEpoch, delivered: false,
    });
}

/**
 * @param {Record<string, any>} game
 * @param {string} from
 * @param {number} id
 */
export function acknowledgeResult(game, from, id) {
    if (!Number.isSafeInteger(id) || id < 1 || game.isSpectator || from !== game.network.hostSteamId) return;
    game.network.sendP2PMessage(from, MessageTypes.GAME_RESULT_ACK, {
        id, roundGeneration: game.roundGeneration, migrationEpoch: game.migrationEpoch || 0, delivered: true,
    });
}

/**
 * @param {Record<string, any>} game
 * @param {{from: string, data?: Record<string, any>}} msg
 */
export function acceptResultAck(game, { from, data }) {
    const check = currentCheck(game);
    if (!check || !data || game._hostPartition || data.id !== check.id || data.delivered !== check.delivering
        || data.roundGeneration !== check.roundGeneration || data.migrationEpoch !== check.migrationEpoch
        || !check.voters.has(from) || !game.players.has(from) || game.players.get(from).isDisconnected
        || sessionTimeMs() >= Math.min(check.expires, check.until)) return;
    check.replies.add(from);
    for (const id of check.replies) {
        if (!game.players.has(id) || game.players.get(id).isDisconnected) check.replies.delete(id);
    }
    if (check.replies.size < check.required) return;
    if (!check.delivering) {
        // The link can fail with replies still in flight. The host can only
        // record a win after the actual result reached the voting seats.
        check.delivering = true;
        const now = sessionTimeMs();
        beginExchange(game, check, now);
        check.retryAt = now + HOST_SUSPECT_MS / 2;
        game.network.broadcastToAll(MessageTypes.GAME_MATCH_END, {
            ...check.result, confirmationId: check.id,
        });
        return;
    }
    game._resultConfirmation = null;
    check.publish(check.result);
}
