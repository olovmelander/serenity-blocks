// @ts-check
// Host roster publication and the lobby events that establish a playable round.
import { emitMultiplayerEvent, MULTIPLAYER_EVENTS } from '../../../events/multiplayer-events.js';
import { MessageTypes } from '../../network/message-types.js';
import { resetFfaInputEpoch } from '../ffa-input-batching.js';
import { normalizeFfaRoundSeed, parseFfaRoundGeneration } from '../ffa-round-policy.js';
import { adoptHostRoster } from './presence.js';
import { routeFfaResync } from './resync-request-handler.js';

/** @param {any} game @param {any} msg */
export function handlePlayerJoined(game, msg) {
    // Host receives join announcement from peer — a peer may only announce
    // ITSELF (§1.3 hole d: forged joins under another id).
    if (game.isHost && msg.data.steamId && msg.data.name) {
        if (msg.from && msg.data.steamId !== msg.from) {
            game._rejectSpoof('LOBBY_PLAYER_JOINED (forged join id)', msg);
            return;
        }
        if (!game.network.hasNegotiatedProtocol?.(msg.from)) {
            game._rejectSpoof('LOBBY_PLAYER_JOINED (handshake incomplete)', msg);
            return;
        }
        console.log(`📢 Host received join from: ${msg.data.name} (${msg.data.steamId})`);
        if (msg.data.steamId !== game.localPlayerId) {
            if (msg.data.asSpectator) {
                game._registerSpectator(msg.data.steamId, msg.data.name);
            } else {
                const knownPlayer = game.players.has(msg.data.steamId);
                if (game.addPlayer(msg.data.steamId, msg.data.name) && !knownPlayer) {
                    routeFfaResync(game, msg.data.steamId, 'join');
                }
            }
        }
    }

    // Peers receive player list update — roster adoption is host-authoritative
    // (§1.3 hole d: any peer could rewrite a peer's roster).
    if (!game.isHost && msg.data.players) {
        if (!game._isFromHost(msg)) {
            game._rejectSpoof('LOBBY_PLAYER_JOINED (roster from non-host)', msg);
            return;
        }
        // A roster carries alive and waiting flags as well as names.
        // A previous round cannot mark a revived opponent dead.
        const { roundGeneration } = msg.data;
        if (roundGeneration !== undefined
            && (!Number.isSafeInteger(roundGeneration) || roundGeneration < game.roundGeneration)) return;
        if (typeof msg.data.spectatorCount === 'number') {
            game.spectatorCount = msg.data.spectatorCount; // mirror host's count for display
        }
        adoptHostRoster(game, msg.data.players, msg.data.spectatorIds);
    }
    // Peer received the host's authoritative roster (joins / ready / color
    // updates). Emit so the PEER's Activity Log records host/other ready changes
    // — the host's broadcast updates isReady in place and otherwise never fires
    // PLAYER_LIST_CHANGED on the peer.
    emitMultiplayerEvent(MULTIPLAYER_EVENTS.PLAYER_LIST_CHANGED, { players: game.players });
}

/** @param {any} game @param {any} msg */
export function handlePlayerLeft(game, msg) {
    // §1.3 hole c: any peer could evict ANY player (steamId comes from
    // attacker-controlled data). A peer may only remove itself; the host may
    // remove anyone.
    if (!game._isSelfOrHost(msg, msg.data?.steamId)) {
        game._rejectSpoof('LOBBY_PLAYER_LEFT', msg);
        return;
    }
    if (game.isHost) game.removePlayer(msg.data.steamId, 'left');
    // Peers follow the roster, except when the host itself says it is leaving.
    else if (msg.data.steamId === game.network.hostSteamId) game.hostMigration.onHostGone('left');
}

/** @param {any} game @param {any} msg */
export function handleGameStart(game, msg) {
    if (game.isHost) return;
    // §1.3 hole a: any peer could force every other peer into a match.
    if (!game._isFromHost(msg)) {
        game._rejectSpoof('LOBBY_GAME_START', msg);
        return;
    }
    // Seed zero is valid. Missing seed is not: reject before adopting the
    // generation or clearing retained input for a match that cannot start.
    const roundSeed = normalizeFfaRoundSeed(msg.data?.sharedSeed);
    if (roundSeed === null) return;
    console.log('📬 Peer received game start from host!');
    const generation = parseFfaRoundGeneration(msg.data?.roundGeneration);
    if (
        generation === null
        || generation < game.roundGeneration
        || generation === game._lastLobbyStartGeneration
    ) return;
    if (generation > game.roundGeneration && game.roundGeneration > 0) game.stopStateSyncLoop();
    if (msg.data.inProgress === true && game.roundGeneration > 0 && generation > game.roundGeneration) {
        // A lost start can strand an existing client on the previous
        // result or with a live loop. Release both before downloading.
        game.hideCountdownOverlay();
        clearTimeout(game._readyBarrierTimer);
        game._readyBarrierTimer = null;
        game._pendingRoundStart = null;
        game.stopGameLoop({ retireLocks: true });
        game._resetMatchProgress();
        game.network.resetSnapshotBaselines?.();
    }
    resetFfaInputEpoch(game);
    const { inputFloor } = msg.data;
    if (msg.data.inProgress === true && !game.isSpectator
        && Number.isSafeInteger(inputFloor) && inputFloor > 0 && inputFloor < Number.MAX_SAFE_INTEGER) {
        // A returning process starts at zero. Its first READY must cover
        // the commands that this host accepted before the crash.
        game.inputSequence = inputFloor;
        game._ffaInputGroupSequence = inputFloor;
    }
    game.roundGeneration = generation;
    game._lastLobbyStartGeneration = generation;
    game.startMatch(roundSeed, msg.data.config, { inProgress: !!msg.data.inProgress });
    // MATCH_STARTED emits after the startMatch countdown completes.
}

/** @param {any} game @param {any} msg */
export function handlePlayerReady(game, msg) {
    // Same class as hole c: ready state may only be toggled by the player
    // itself (or relayed by the host).
    if (!game._isSelfOrHost(msg, msg.data?.steamId)) {
        game._rejectSpoof('LOBBY_PLAYER_READY', msg);
        return;
    }
    const player = game.players.get(msg.data.steamId);
    const isReady = msg.data.isReady === true; // only a change is news: each rebuilds the waiting room
    if (player && player.isReady !== isReady) {
        player.isReady = isReady;
        console.log(`${player.name} is ${isReady ? 'ready' : 'not ready'}`);
        // Even in a duel an earlier host roster can cross the ready press.
        // Echo the accepted change to the sender as well as other seats.
        if (game.isHost && game.gamePhase === 'waiting') {
            game.broadcastPlayerList();
        }
        emitMultiplayerEvent(MULTIPLAYER_EVENTS.PLAYER_LIST_CHANGED, { players: game.players });
    }
}

/** Send one roster to a recovering peer or publish a change to the whole room.
 * @param {any} game
 * @param {string|null} [recipient]
 */
export function sendLobbyRoster(game, recipient = null) {
    if (!game.isHost) return;

    const playerList = Array.from(game.players.values()).map((p) => ({
        steamId: p.steamId,
        name: p.name,
        color: p.color,
        isReady: p.isReady,
        isAlive: p.isAlive,
        // Reliable carrier for the late-joiner waiting state so the peer has it the moment it
        // builds the mini-board (before the first snapshot decodes) — no skull→waiting flicker.
        awaitingSpawn: p.awaitingSpawn === true,
        isDisconnected: p.isDisconnected || false, // Broadcast disconnect status
    }));

    /** @type {LobbyRosterSnapshot} */
    const roster = {
        roundGeneration: game.roundGeneration,
        players: playerList,
        spectatorCount: game.spectators?.size || 0,
        spectatorIds: Array.from(game.spectators || []),
    };
    if (recipient !== null) {
        game.network.sendP2PMessage(recipient, MessageTypes.LOBBY_PLAYER_JOINED, roster);
        return;
    }
    game.network.broadcastToAll(MessageTypes.LOBBY_PLAYER_JOINED, roster);

    // Keep the discoverable lobby entry's player count + status current so the
    // lobby browser shows Join / "Join (next round)" / Watch correctly for late arrivals.
    game._advertiseLobbyState();
}

/** @param {any} game @param {boolean} isReady */
export function setLobbyReady(game, isReady) {
    const localPlayer = game.players.get(game.localPlayerId);
    if (localPlayer) {
        localPlayer.isReady = isReady;

        // Broadcast to everyone
        if (game.isHost) {
            game.broadcastPlayerList();
        } else if (game.handshakeComplete === false) {
            // The waiting room can appear before WELCOME. No lobby traffic
            // is allowed yet. Undoing Ready cancels the unsent press.
            game._readyJoinNonce = isReady ? game._joinHandshakeNonce : null;
        } else {
            game.network.sendP2PMessage(game.network.hostSteamId, MessageTypes.LOBBY_PLAYER_READY, {
                steamId: game.localPlayerId,
                isReady,
            });
        }
        // Reflect the local player's OWN ready toggle in this client's Activity Log.
        emitMultiplayerEvent(MULTIPLAYER_EVENTS.PLAYER_LIST_CHANGED, { players: game.players });
    }
}
