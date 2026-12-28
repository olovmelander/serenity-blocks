// @ts-check
import { sessionTimeMs } from '../../network/session-time.js';
import { MessageTypes } from '../../network/message-types.js';
import { hasFfaReturnedToLobby } from '../ffa-round-policy.js';
import { routeFfaResync } from './resync-request-handler.js';

/**
 * Establish the round and host input floor before the first download.
 * @param {any} game
 * @param {string} steamId
 * @param {number} [inputFloor]
 */
export function sendLiveMatchStart(game, steamId, inputFloor = 0) {
    game.network.sendP2PMessage?.(steamId, MessageTypes.LOBBY_GAME_START, {
        sharedSeed: game.sharedSeed,
        config: game.matchConfig,
        inProgress: true,
        roundGeneration: game.roundGeneration,
        ...(Number.isSafeInteger(inputFloor) && inputFloor > 0 ? { inputFloor } : {}),
    });
}

// Until the session nonce arrives, a peer's pings fail normal envelope
// validation. Retry only the welcome, never accept old-session gameplay.
const pendingWelcomes = new WeakMap();

/** @param {any} game @param {string} id @param {Record<string, any>} welcome */
export function sendSessionWelcome(game, id, welcome) {
    if (!pendingWelcomes.has(game)) pendingWelcomes.set(game, new Map());
    const now = sessionTimeMs();
    pendingWelcomes.get(game).set(id, { welcome, retryAt: now + 1500, until: now + 15000 });
    game.network.sendP2PMessage(id, MessageTypes.NET_WELCOME, welcome);
}

/** @param {any} game @param {number} now */
export function retrySessionWelcomes(game, now) {
    const pending = pendingWelcomes.get(game);
    if (!pending?.size || !game.isHost || game._disposed) return;
    const { network } = game;
    pending.forEach((entry, id) => {
        if (now > entry.until || entry.welcome.matchNonce !== network.matchNonce
            || entry.welcome.hostSteamId !== game.localPlayerId
            || !network.hasNegotiatedProtocol(id)
            || (!game.players.has(id) && !game.spectators.has(id))) {
            pending.delete(id);
        } else if (now >= entry.retryAt) {
            entry.retryAt = now + 2000;
            network.sendP2PMessage(id, MessageTypes.NET_WELCOME, entry.welcome);
        }
    });
}

const IN_LOBBY = 3;

/** @param {any} game */
function resultStage(game) {
    // A new arrival can download the lobby at the previous match's
    // generation without ever having opened its boards.
    if (hasFfaReturnedToLobby(game)
        || (game.gamePhase === 'waiting' && !game._lastLobbyStartGeneration && !game._matchStarting)) return IN_LOBBY;
    if (!game.lastMatchResults) return 0;
    return game.lastMatchResults.isGameOver ? 2 : 1;
}

/** Piggyback a receipt on the normal one-second ping. @param {any} game */
export function roundReceipt(game) {
    return { roundGeneration: game.roundGeneration, resultStage: resultStage(game) };
}

// Each result owns its own rate limit. A Survivor outcome can be promoted
// to a final result in the same round, which needs a separate acknowledgement.
const nextRetry = new WeakMap();
const nextStart = new WeakMap();

/** @param {any} game @param {string} id */
export function forgetRoundDelivery(game, id) {
    pendingWelcomes.get(game)?.delete(id);
    nextStart.get(game)?.delete(id);
    nextRetry.get(game.lastMatchResults)?.delete(id);
    nextRetry.get(game)?.delete(id);
}

/**
 * A client can miss a whole round transition, including the seed. Re-enter
 * as a live joiner and download the current board. Replaying the countdown
 * would start this player several seconds behind the rest of the room.
 * @param {any} game
 * @param {string} steamId
 */
function repairRoundStart(game, steamId) {
    if (game.gamePhase !== 'playing') return;
    if (!nextStart.has(game)) nextStart.set(game, new Map());
    const retry = nextStart.get(game);
    const now = sessionTimeMs();
    if (retry.get(steamId) > now) return;
    retry.forEach((until, id) => { if (until <= now) retry.delete(id); });
    retry.set(steamId, now + 2000);
    sendLiveMatchStart(game, steamId, game.players.get(steamId)?.lastInputSeq);
    routeFfaResync(game, steamId, 'round_recovery');
}

/**
 * An admitted peer can ask only for itself. Never apply a peer's phase to
 * the host and never make other clients download a copy they already have.
 * @param {any} game
 * @param {string} steamId
 * @param {Record<string, any>} receipt
 */
export function checkRoundReceipt(game, steamId, receipt) {
    if (!game.isHost || game._disposed || steamId === game.localPlayerId) return;
    const seat = game.players?.get(steamId);
    if (seat?.isDisconnected || (!seat && !game.spectators?.has(steamId))) return;
    if (!Number.isSafeInteger(receipt.roundGeneration) || receipt.roundGeneration < 0
        || ![0, 1, 2, IN_LOBBY].includes(receipt.resultStage)) return;
    // Only a ping in this session can reach the handler.
    pendingWelcomes.get(game)?.delete(steamId);
    const behind = receipt.roundGeneration < game.roundGeneration;
    if (behind && game.gamePhase === 'playing') {
        repairRoundStart(game, steamId);
        return;
    }
    if (receipt.roundGeneration > game.roundGeneration
        || (!behind && receipt.resultStage >= resultStage(game))) return;
    const result = game.lastMatchResults;
    const returned = hasFfaReturnedToLobby(game);
    if (returned) {
        // A new arrival in the waiting room has no previous match to leave.
        if (game.gamePhase !== 'waiting' || receipt.roundGeneration === 0) return;
    } else if (game.gamePhase !== 'finished' || result?.roundGeneration !== game.roundGeneration) return;

    // Results and the return that follows them need independent retries.
    const owner = returned ? game : result;
    if (!nextRetry.has(owner)) nextRetry.set(owner, new Map());
    const retry = nextRetry.get(owner);
    const now = sessionTimeMs();
    if (retry.get(steamId) > now) return;
    retry.set(steamId, now + 2000);
    if (returned) {
        // A blackout can also lose every ready change since the match ended.
        game.broadcastPlayerList(steamId);
        game.network.sendP2PMessage(steamId, MessageTypes.RETURN_TO_LOBBY, { roundGeneration: game.roundGeneration });
        return;
    }
    // The clock can expire during Survivor's round break. A peer missing
    // that restart needs the new generation but must never start its loop.
    game.network.sendP2PMessage(steamId, MessageTypes.GAME_MATCH_END, behind ? {
        ...result,
        recovery: { sharedSeed: game.sharedSeed, config: game.matchConfig },
    } : result);
}
