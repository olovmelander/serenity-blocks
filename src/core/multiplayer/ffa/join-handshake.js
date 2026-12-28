// @ts-check

import { emitMultiplayerEvent, MULTIPLAYER_EVENTS } from '../../../events/multiplayer-events.js';
import { MessageTypes } from '../../network/message-types.js';
import {
    acceptsEnvelopeVersionOffer,
    getProtocolRejectionMessage,
    PROTOCOL_REJECTION_REASONS,
} from '../../network/protocol-version.js';
import { compareMatchCompatibility, MATCH_COMPATIBILITY } from '../../network/match-compatibility.js';
import {
    isJoinDownloadActive,
    isJoinHandshakeComplete,
    JOIN_LIFECYCLE_EVENTS,
    JOIN_LIFECYCLE_STATES,
    transitionFfaJoinState,
} from './join-lifecycle.js';
import { matchIsOn, reclaimHeldSeat, welcomeBack } from './presence.js';
import { retireFfaInputProducer } from '../ffa-input-batching.js';
import { forgetRoundDelivery, sendLiveMatchStart, sendSessionWelcome } from './round-delivery.js';
import { retireFfaPeerResync } from './resync-input-barrier-adapter.js';
import { routeFfaResync } from './resync-request-handler.js';

const LOBBY_FULL_MESSAGE = 'This lobby is full. Choose another match or try again later.';
const HOST_UNREACHABLE_MESSAGE = 'The host did not answer. The lobby may have closed, so try another match.';

/**
 * How long an unanswered join waits after its last HELLO (twelve go out 700 ms apart)
 * before it gives up: about 10 s in all. It used to wait forever in an empty waiting
 * room, for example when the lobby owner is not the game host after a migration
 * (audit NET-03).
 */
export const JOIN_ANSWER_GRACE_MS = 2300;

/** @param {any} game */
export function buildJoinProtocolOffer(game) {
    const offer = game.network.getProtocolOffer();
    game._lastJoinProtocolOffer = offer;
    return {
        // Exact-version legacy hosts read this field. Advertising the minimum
        // preserves overlap while new hosts use the full range below.
        protocolVersion: offer.minVersion,
        minVersion: offer.minVersion,
        maxVersion: offer.maxVersion,
        envelopeVersion: game.network.envelopeVersion,
        minEnvelopeVersion: game.network.envelopeVersion,
        maxEnvelopeVersion: game.network.envelopeVersion,
        // Snapshot body, resync sidecar and versus rules in one number (network/match-compatibility.js).
        matchCompatibility: MATCH_COMPATIBILITY,
        handshakeNonce: game._joinHandshakeNonce ?? null,
    };
}

/**
 * Why a build with the other compatibility number cannot join, in the words the joiner reads,
 * or null when both builds can play together.
 * @param {unknown} remote the other side's number
 * @param {'host' | 'joiner'} self which side is asking
 * @returns {string | null} a PROTOCOL_REJECTION_REASONS value
 */
function compatibilityRejection(remote, self) {
    const other = compareMatchCompatibility(remote);
    if (other === 'same') return null;
    // The reasons are worded for the joiner: whoever is behind has to update.
    const joinerIsBehind = self === 'host' ? other === 'older' : other === 'newer';
    return joinerIsBehind
        ? PROTOCOL_REJECTION_REASONS.UPDATE_REQUIRED
        : PROTOCOL_REJECTION_REASONS.HOST_UPDATE_REQUIRED;
}

/** @param {any} game */
function cancelJoinAnnounce(game) {
    if (game._announceTimer) clearTimeout(game._announceTimer);
    game._announceTimer = null;
}

/** @param {string} reason */
function localRejectionMessage(reason) {
    if (reason === 'lobby_full') return LOBBY_FULL_MESSAGE;
    if (reason === 'host_unreachable') return HOST_UNREACHABLE_MESSAGE;
    return getProtocolRejectionMessage(reason);
}

/**
 * After the last HELLO: give the join up as 'host_unreachable' unless a WELCOME arrives
 * within JOIN_ANSWER_GRACE_MS. Returns the timer for game._announceTimer, so a WELCOME,
 * a rejection or teardown cancels it like the HELLO retries; null once answered.
 * @param {any} game
 */
export function scheduleUnansweredJoinRejection(game) {
    if (game.handshakeComplete) return null;
    return setTimeout(() => {
        game._announceTimer = null;
        if (game.handshakeComplete || game.isHost || game._disposed) return;
        applyTerminalJoinRejection(game, {
            reason: 'host_unreachable',
            handshakeNonce: game._joinHandshakeNonce ?? null,
        });
    }, JOIN_ANSWER_GRACE_MS);
}

/** @param {any} game @param {any} data */
function retiredJoinReply(game, data) {
    return game._disposed || game.joinState === JOIN_LIFECYCLE_STATES.REJECTED
        || game.joinState === JOIN_LIFECYCLE_STATES.CLOSED
        || (data?.handshakeNonce && game._joinHandshakeNonce && data.handshakeNonce !== game._joinHandshakeNonce);
}

/** @param {any} game @param {any} data */
function applyTerminalJoinRejection(game, data = {}) {
    if (retiredJoinReply(game, data)) return;
    const reason = typeof data.reason === 'string' ? data.reason : 'rejected';
    const signature = `${reason}:${data.minVersion ?? ''}:${data.maxVersion ?? ''}`;
    if (game._lastJoinRejection === signature) return;
    game._lastJoinRejection = signature;
    game._readyJoinNonce = null;
    transitionFfaJoinState(game, JOIN_LIFECYCLE_EVENTS.REJECT, { reason });
    cancelJoinAnnounce(game);
    game.network.clearNegotiatedProtocol?.(game.network.hostSteamId);
    emitMultiplayerEvent(MULTIPLAYER_EVENTS.JOIN_REJECTED, {
        reason,
        message: localRejectionMessage(reason),
        minVersion: data.minVersion ?? null,
        maxVersion: data.maxVersion ?? null,
    });
}

/** @param {any} game @param {any} result @param {string} reason @param {string|null} [handshakeNonce] */
function buildWelcomePayload(game, result, reason, handshakeNonce = null) {
    const selectedVersion = result.protocolVersion ?? null;
    return {
        // Kept for exact-version clients during rollout.
        protocolVersion: selectedVersion ?? game.network.protocolVersion,
        selectedVersion,
        minVersion: result.minVersion,
        maxVersion: result.maxVersion,
        envelopeVersion: game.network.envelopeVersion,
        matchCompatibility: MATCH_COMPATIBILITY,
        featureFlags: [],
        matchId: game.network.matchId,
        matchNonce: game.network.matchNonce,
        roundGeneration: game.roundGeneration,
        hostSteamId: game.network.hostSteamId,
        accepted: result.accepted,
        reason,
        message: result.message ?? null,
        handshakeNonce,
    };
}

/** @param {any} game @param {any} msg @param {any} result */
function rejectHello(game, msg, result) {
    game.network.clearNegotiatedProtocol?.(msg.from);
    const payload = buildWelcomePayload(
        game,
        result,
        result.reason,
        msg.data?.handshakeNonce ?? null,
    );
    // Stamp terminal bootstrap packets with the requester's exact wire version
    // so already-shipped equality-only clients can still read the rejection.
    const requesterVersion = msg.protocolVersion ?? msg.data?.protocolVersion;
    const options = requesterVersion ? {
        protocolVersion: requesterVersion,
        envelopeVersion: msg.envelopeVersion,
    } : undefined;
    game.network.sendP2PMessage(msg.from, MessageTypes.NET_WELCOME, payload, options);
    game.network.sendP2PMessage(msg.from, MessageTypes.JOIN_REJECTED, {
        reason: result.reason,
        message: result.message,
        minVersion: result.minVersion,
        maxVersion: result.maxVersion,
        handshakeNonce: msg.data?.handshakeNonce ?? null,
    }, options);
}

/**
 * Record the join-attempt nonce a peer announced with. Returns true when it
 * replaces a different one — the peer restarted its client and is joining again,
 * rather than retrying one announce (retries share a nonce).
 * @param {any} game @param {string} steamId @param {unknown} nonce
 */
function noteJoinNonce(game, steamId, nonce) {
    if (typeof nonce !== 'string' || !nonce) return false;
    if (!game._joinNonceByPeer) game._joinNonceByPeer = new Map();
    const previous = game._joinNonceByPeer.get(steamId);
    game._joinNonceByPeer.set(steamId, nonce);
    // A successor inherits the roster without the original HELLO nonces.
    return previous !== nonce && (previous !== undefined || matchIsOn(game));
}

/** A permanently removed seat or watcher owns no pending sends. @param {any} game @param {string} id */
export function retireJoinedPeer(game, id) {
    if (game.isHost) retireFfaPeerResync(game, id, 'removed');
    clearTimeout(game._rejoinCooldowns?.get(id)?.timer);
    game._rejoinCooldowns?.delete(id);
    game._joinNonceByPeer?.delete(id);
    forgetRoundDelivery(game, id);
    game.network?.clearNegotiatedProtocol?.(id);
}

/** @param {any} game @param {string} id */
export function removeSpectator(game, id) {
    if (!game.spectators?.delete(id)) return false;
    retireJoinedPeer(game, id);
    if (game.isHost) game.broadcastPlayerList();
    return true;
}

/** A real client restart takes seconds; one sender's rejoins are served at most this often. */
export const REJOIN_MIN_INTERVAL_MS = 2000;

/**
 * Send a rejoining roster member the roster and its resync. Each rejoin broadcasts the
 * roster to everyone, so a client rotating join nonces made the host flood every peer:
 * one is served at once, and any more inside the interval are folded into one served
 * when it ends.
 * @param {any} game
 * @param {string} steamId
 */
export function serveRejoin(game, steamId) {
    game._rejoinCooldowns ??= new Map();
    const cooling = game._rejoinCooldowns.get(steamId);
    if (cooling) {
        cooling.again = true;
        return;
    }
    const live = matchIsOn(game);
    if (live) {
        // A new process cannot answer the previous process's input barrier.
        retireFfaPeerResync(game, steamId, 'rejoin');
    }
    game.broadcastPlayerList();
    if (live) sendLiveMatchStart(game, steamId, retireFfaInputProducer(game, steamId));
    routeFfaResync(game, steamId, 'rejoin');
    const cooldown = { again: false, timer: null };
    cooldown.timer = setTimeout(() => {
        game._rejoinCooldowns.delete(steamId);
        if (!cooldown.again || game._disposed || !game.isHost) return;
        if (game.players.has(steamId) || game.spectators.has(steamId)) serveRejoin(game, steamId);
    }, REJOIN_MIN_INTERVAL_MS);
    game._rejoinCooldowns.set(steamId, cooldown);
}

/** @param {any} game @param {any} registry */
export function registerJoinHandshakeHandlers(game, registry) {
    registry.register(MessageTypes.NET_HELLO, (msg) => {
        if (!game.isHost || game._disposed) return;
        game.network.lockProtocolSession?.();
        const result = game.network.negotiateProtocol(msg.data);
        if (!acceptsEnvelopeVersionOffer(
            msg.data,
            msg.envelopeVersion,
            game.network.envelopeVersion,
        )) {
            result.accepted = false;
            result.protocolVersion = null;
            result.reason = PROTOCOL_REJECTION_REASONS.ENVELOPE_MISMATCH;
            result.message = getProtocolRejectionMessage(result.reason);
        }

        // Two builds can agree on a protocol version and still be unable to play: the body,
        // the sidecar or the rules moved. Say "update" here instead of failing a resync later.
        const compatibility = compatibilityRejection(msg.data?.matchCompatibility, 'host');
        if (compatibility) {
            result.accepted = false;
            result.protocolVersion = null;
            result.reason = compatibility;
            result.message = getProtocolRejectionMessage(compatibility);
        }

        const existingPlayer = game.players.get(msg.from);
        const existingSpectator = game.spectators.has(msg.from);
        const isNewPlayer = !existingPlayer && !existingSpectator && !msg.data?.asSpectator;
        const capacity = game.matchConfig?.maxPlayers || 8;
        if (result.accepted && isNewPlayer && game.players.size >= capacity) {
            result.accepted = false;
            result.protocolVersion = null;
            result.reason = 'lobby_full';
            result.message = LOBBY_FULL_MESSAGE;
        }

        if (!result.accepted || !result.protocolVersion
            || !game.network.setNegotiatedProtocol(msg.from, result.protocolVersion)) {
            if (result.accepted) {
                result.accepted = false;
                result.protocolVersion = null;
                result.reason = PROTOCOL_REJECTION_REASONS.INVALID_SELECTION;
                result.message = getProtocolRejectionMessage(result.reason);
            }
            rejectHello(game, msg, result);
            return;
        }

        // WELCOME is deliberately first on the reliable channel. The peer adopts
        // the selected session before roster, match metadata, or resync arrives.
        game.network.sendP2PMessage(
            msg.from,
            MessageTypes.NET_WELCOME,
            buildWelcomePayload(game, result, 'ok', msg.data?.handshakeNonce ?? null),
        );

        const rejoined = noteJoinNonce(game, msg.from, msg.data?.handshakeNonce);

        if (existingPlayer || existingSpectator) {
            // A new process needs the seed and input sequence even when it
            // returns after the host has already knocked out its old seat.
            if (rejoined) {
                reclaimHeldSeat(game, msg.from);
                serveRejoin(game, msg.from);
            } else {
                welcomeBack(game, msg.from, 'reconnect');
            }
            return;
        }

        if (msg.data?.asSpectator) {
            game._registerSpectator(msg.from, msg.data?.name || 'Spectator');
            return;
        }

        const added = game.addPlayer(msg.from, msg.data?.name || 'Player');
        if (added) {
            game.queueResync(msg.from);
            return;
        }

        game.network.clearNegotiatedProtocol(msg.from);
        rejectHello(game, msg, {
            ...result,
            accepted: false,
            protocolVersion: null,
            reason: 'join_failed',
            message: 'The host could not add this player to the match.',
        });
    });

    registry.register(MessageTypes.NET_WELCOME, (msg) => {
        if (game.isHost || retiredJoinReply(game, msg.data)) return;
        if (!msg.data?.accepted) {
            applyTerminalJoinRejection(game, msg.data);
            return;
        }

        // A round announcement may overtake the HELLO reply. It carries no
        // attempt nonce. Keep retrying HELLO until our own offer is answered.
        if (!isJoinHandshakeComplete(game.joinState) && msg.data.reason === 'match_start'
            && !msg.data.handshakeNonce) return;

        const { roundGeneration } = msg.data;
        // Bootstrap messages can arrive across session boundaries. A fresh
        // envelope does not give an old welcome permission to roll us back.
        if (isJoinHandshakeComplete(game.joinState) && game.network.matchNonce
            && msg.data.matchNonce !== game.network.matchNonce
            && (!Number.isSafeInteger(roundGeneration)
                || roundGeneration <= Math.max(game.roundGeneration || 0, game._welcomeRound || 0))) return;

        // The host checks the joiner's number; a host that predates the number checks nothing,
        // so the joiner checks the host's too.
        const compatibility = compatibilityRejection(msg.data.matchCompatibility, 'joiner');
        if (compatibility) {
            applyTerminalJoinRejection(game, { reason: compatibility });
            return;
        }

        const selectedVersion = msg.data.selectedVersion ?? msg.data.protocolVersion;
        const offer = game._lastJoinProtocolOffer ?? game.network.getProtocolOffer();
        const senderMatchesHost = !msg.from
            || !game.network.hostSteamId
            || msg.from === game.network.hostSteamId;
        const identityIsValid = senderMatchesHost
            && Boolean(msg.data.matchId && msg.data.matchNonce && msg.data.hostSteamId)
            && (!msg.from || msg.data.hostSteamId === msg.from)
            && (!game.network.matchId || msg.data.matchId === game.network.matchId);
        const selectionIsValid = game.network.acceptsProtocolSelection(selectedVersion, offer)
            && (!msg.protocolVersion || msg.protocolVersion === selectedVersion)
            && (msg.data.envelopeVersion ?? msg.envelopeVersion) === game.network.envelopeVersion
            && (!msg.envelopeVersion || msg.envelopeVersion === game.network.envelopeVersion);
        const attemptIsValid = isJoinHandshakeComplete(game.joinState)
            || msg.data.selectedVersion == null
            || (Boolean(game._joinHandshakeNonce)
                && msg.data.handshakeNonce === game._joinHandshakeNonce);

        if (!identityIsValid || !selectionIsValid || !attemptIsValid
            || !game.network.setNegotiatedProtocol(msg.from, selectedVersion)) {
            applyTerminalJoinRejection(game, {
                reason: PROTOCOL_REJECTION_REASONS.INVALID_SELECTION,
            });
            return;
        }

        // A rematch can arrive before the previous result. Stop only the
        // previous round's download. A repeated welcome is harmless.
        if (isJoinDownloadActive(game.joinState) && roundGeneration > game.roundGeneration) {
            game.stopStateSyncLoop();
        }
        game.network.matchId = msg.data.matchId;
        game.network.matchNonce = msg.data.matchNonce;
        if (Number.isSafeInteger(roundGeneration)) {
            game._welcomeRound = Math.max(game._welcomeRound || 0, roundGeneration);
        }
        game.network.hostSteamId = msg.data.hostSteamId;
        if (!isJoinDownloadActive(game.joinState)) {
            transitionFfaJoinState(game, JOIN_LIFECYCLE_EVENTS.WELCOME_ACCEPTED, {
                hostSteamId: msg.data.hostSteamId,
                protocolVersion: selectedVersion,
            });
        }
        game._lastJoinRejection = null;
        cancelJoinAnnounce(game);
        const readyNonce = game._readyJoinNonce;
        game._readyJoinNonce = null;
        if (readyNonce && readyNonce === game._joinHandshakeNonce && readyNonce === msg.data.handshakeNonce
            && game.gamePhase === 'waiting' && !game.isSpectator) {
            game.setReady(true);
        }
    });

    registry.register(MessageTypes.JOIN_REJECTED, (msg) => {
        if (!game.isHost) applyTerminalJoinRejection(game, msg.data);
    });
}

/** @param {any} game @param {any} session @param {string} [reason] */
export function broadcastSessionWelcome(game, session, reason = 'match_start') {
    const offer = game.network.getProtocolOffer();
    const selectedVersion = session.protocolVersion;
    game.network.connectedPeers.forEach((peerInfo, steamId) => {
        if (!game.network.hasNegotiatedProtocol(steamId)) return;
        sendSessionWelcome(game, steamId, {
            protocolVersion: selectedVersion,
            selectedVersion,
            minVersion: offer.minVersion,
            maxVersion: offer.maxVersion,
            envelopeVersion: game.network.envelopeVersion,
            matchCompatibility: MATCH_COMPATIBILITY,
            featureFlags: [],
            matchId: session.matchId,
            matchNonce: session.matchNonce,
            roundGeneration: game.roundGeneration,
            hostSteamId: session.hostSteamId,
            accepted: true,
            reason,
        });
    });
}
