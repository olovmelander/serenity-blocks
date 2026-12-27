// @ts-check
import { MessageTypes } from '../../network/message-types.js';

/** @param {any} game */
function resultStage(game) {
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
    const result = game.lastMatchResults;
    if (!result || result.roundGeneration !== game.roundGeneration
        || receipt.roundGeneration !== game.roundGeneration
        || ![0, 1].includes(receipt.resultStage) || receipt.resultStage >= resultStage(game)) return;

    if (!nextRetry.has(result)) nextRetry.set(result, new Map());
    const retry = nextRetry.get(result);
    const now = Date.now();
    if (retry.get(steamId) > now) return;
    retry.set(steamId, now + 2000);
    game.network.sendP2PMessage(steamId, MessageTypes.GAME_MATCH_END, result);
}
