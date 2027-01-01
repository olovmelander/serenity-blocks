// @ts-check

import { retirePieceOwner } from '../../active-piece.js';
import { emitMultiplayerEvent, MULTIPLAYER_EVENTS } from '../../../events/multiplayer-events.js';
import { ELECTION_STEP_MS, HOST_GONE_MS, SUCCESSOR_ECHO_MS } from '../../network/host-migration.js';
import { pingTimestampMs, sessionTimeMs } from '../../network/session-time.js';
import { MessageTypes } from '../../network/message-types.js';
import { peerColor } from '../../network/peer-text.js';
import { MAX_LOBBY_PLAYERS } from './host-match-config.js';
import { cancelFfaRoundRestart } from '../ffa-round-policy.js';
import { checkRoundReceipt, retrySessionWelcomes, roundReceipt } from './round-delivery.js';
import { retryResultCheck } from './result-confirmation.js';
import { recordSnapshotReceipt, snapshotReceipt } from './snapshot-pressure.js';
import { routeFfaResync } from './resync-request-handler.js';
import { RESYNC_INPUT_BARRIER_RETRY_MS } from './resync-input-barrier.js';

/**
 * Who is still in the match, and what becomes of those who are not.
 *
 * Every packet a peer sends is a sign of life (SteamNetworking.peerLiveness). In every
 * phase the host beats to everyone once a second and each peer pings the host once a
 * second; a peer that leaves on purpose says so (LOBBY_PLAYER_LEFT); Steam reports lobby
 * departures and failed sessions. A player the host has not heard from in
 * DEPARTED_AFTER_MS mid-round (DEPARTED_IDLE_AFTER_MS otherwise) has departed:
 * - outside a round they leave the roster at once;
 * - mid-round they are knocked out, credited to their last attacker, and their seat is
 *   held for DEPARTED_SEAT_HOLD_MS in case they come back;
 * - a match left with one player is over, and that player wins it: in a duel, leaving
 *   loses.
 * Peers adopt the host's roster whole, so everyone sees the same players.
 *
 * Nothing used to do any of this. Nobody sent LOBBY_PLAYER_LEFT, the transport's
 * disconnect monitor had no callers, and peers never removed anyone, so a player who
 * left stayed on every roster: alive, taking garbage, revived each round. A duel whose
 * other player left never ended.
 */

/** Silence after which the host takes a player for gone mid-round. */
export const DEPARTED_AFTER_MS = 5000;
/**
 * The same outside a round, where nothing is urgent and a busy peer (loading the match)
 * must not lose its place. Leaves are announced, so this is only the backstop.
 */
export const DEPARTED_IDLE_AFTER_MS = 15_000;
/** How long a departed player's seat is held mid-match. */
export const DEPARTED_SEAT_HOLD_MS = 10_000;
/** The session pulse: the host's beat, each peer's ping. */
export const SESSION_PULSE_MS = 1000;

/** @type {WeakMap<object, {host: string, since: number}>} */
const pendingPings = new WeakMap();

/** A reply to the current host's first unanswered ping or a later one.
 * @param {Record<string, any>} game
 * @param {{from?: string, data?: Record<string, any>}} msg
 */
export function noteSessionPong(game, msg) {
    const pending = pendingPings.get(game);
    const sentAt = msg.data?.sentAt;
    if (pending && msg.from === pending.host && pending.host === game.network?.hostSteamId
        && Number.isFinite(sentAt) && sentAt >= pending.since) pendingPings.delete(game);
}

/** @param {Record<string, any>|null|undefined} player */
export const isDeparted = (player) => player?.isDisconnected === true;

/** Invalidate pending clear callbacks before the seat loses ownership.
 * @param {Record<string, any>} player
 */
export function retireSeatLock(player) {
    if (player.gameState?.isProcessingPhysics) player.gameState.retireLock();
}

/**
 * The roster players still in the match.
 * @param {Record<string, any>} game
 * @returns {Array<Record<string, any>>}
 */
export function presentPlayers(game) {
    return Array.from(game.players?.values?.() || []).filter((player) => player && !isDeparted(player));
}

/**
 * Host: a match is on (its start countdown, a round, a round's ready barrier, or the beat
 * between rounds). A player who joins then waits for the next round: added from the
 * phase alone, one who arrived during a countdown or a beat was a live player with no
 * board who never got the match start, and the round could not end without them.
 * @param {Record<string, any>} game
 */
export function matchIsOn(game) {
    if (game.gamePhase === 'playing' || game._matchStarting === true) return true;
    if (typeof game._pendingRoundStart === 'function') return true;
    return game.gamePhase === 'finished' && game._roundRestartTimer != null;
}

/**
 * Host: the status the lobby listing advertises, in the browser's join semantics. A match
 * that is on (matchIsOn: its countdown and the beat between rounds included) is 'playing'
 * (drop-in and Watch), a match that is over is 'finished', the waiting room is 'open'.
 * Reading the 'playing' phase alone listed every round after the first as "finished",
 * which disabled Join and hid drop-in (audit NET-05).
 * @param {Record<string, any>} game
 * @returns {'playing' | 'finished' | 'open'}
 */
export function lobbyStatus(game) {
    if (matchIsOn(game)) return 'playing';
    return game.gamePhase === 'finished' ? 'finished' : 'open';
}

/**
 * When repairs compete for host upload, keep an ordered heartbeat out of
 * the way of the guest already waiting for a clear. Leave isolated repairs
 * alone. READY proves this guest heard a reliable PREPARE this pulse.
 * Only one beat can qualify before the request is a full pulse old.
 * @param {Record<string, any>} game
 * @param {number} now
 */
function clearingPeer(game, now) {
    if (game.gamePhase !== 'playing' || !game.pendingResyncs?.length
        || (game.hostResyncInputBarriers?.size ?? 0) < 2 || game._hostPartition) return null;
    for (const [id, barrier] of game.hostResyncInputBarriers) {
        if (barrier.status !== 'requirement' || !barrier.acceptsBoard || barrier.reason !== 'desync_detected'
            || barrier.roundGeneration !== game.roundGeneration || !Number.isFinite(barrier.readyAt)
            || !Number.isFinite(barrier.preparedAt) || barrier.readyAt > now
            || barrier.readyAt - barrier.preparedAt < RESYNC_INPUT_BARRIER_RETRY_MS
            || now - barrier.preparedAt >= SESSION_PULSE_MS) continue;
        const seat = game.players.get(id);
        if (seat?.isAlive && !seat.isDisconnected && !seat.awaitingSpawn && seat.lastInputSeq === barrier.inputFence
            && seat.gameState?.isProcessingPhysics && game.pendingResyncs.includes(id)) return id;
    }
    return null;
}

/**
 * The session pulse, on every side and in every phase: the host beats to everyone and
 * looks for departures; a peer pings the host (which answers, for the round trip).
 * @param {Record<string, any>} game
 * @param {number} timestamp Host heartbeat date.
 * @param {number|null} [graceSince] Local loading stall. Keep sending during recovery.
 */
export function pulseFfaSession(game, timestamp, graceSince = null) {
    const { network } = game;
    if (game._disposed || !network) return;
    if (game.isHost) {
        const elapsed = sessionTimeMs();
        const guest = clearingPeer(game, elapsed);
        network.broadcastToAll(MessageTypes.NET_HEARTBEAT, { timestamp }, guest ? { fastHeartbeat: guest } : undefined);
        retrySessionWelcomes(game, elapsed);
        game.hostMigration?.repeatContactReply?.(elapsed);
        // Avoid inferring a partition while the first playable frame is
        // draining the lobby queue. On a second stall, check each seat
        // against the previous wake even if GO has already fired.
        if (graceSince === null) noteSilentPeers(game, elapsed);
        else if (game.gamePhase === 'waiting' || Number.isFinite(graceSince)) {
            noteSilentPeers(game, elapsed, elapsed - graceSince);
        }
    } else if (network.hostSteamId && network.sessionProtocolVersion) {
        // A quiet player or watcher may send nothing except these pings.
        // After two missed replies use the reliable lane for one pulse.
        // Keep the same traffic cadence and leave crash detection unchanged.
        const host = network.hostSteamId;
        const pending = pendingPings.get(game);
        const now = pingTimestampMs();
        const ping = { sentAt: now, ...roundReceipt(game), ...snapshotReceipt(game) };
        if (!pending || pending.host !== host || now < pending.since) {
            pendingPings.set(game, { host, since: now });
        } else if (now - pending.since >= 2 * SESSION_PULSE_MS && network.sendP2PMessage) {
            pending.since = now;
            network.sendP2PMessage(host, MessageTypes.NET_PING, { ...ping, presenceOnly: true });
            return;
        }
        network.sendUnreliable?.(host, MessageTypes.NET_PING, ping);
    }
}

/**
 * Host: answer a peer's ping on the unreliable lane, so the round trip is not inflated
 * by reliable resends.
 * @param {Record<string, any>} game
 * @param {{from?: string, data?: Record<string, any>}} msg
 */
export function answerPing(game, msg) {
    const sentAt = msg?.data?.sentAt;
    if (!game.isHost || game._disposed || !msg.from || !Number.isFinite(sentAt)) return;
    if (msg.data?.presenceOnly !== true) game.network.sendUnreliable?.(msg.from, MessageTypes.NET_PONG, { sentAt });
    recordSnapshotReceipt(game, msg.from, msg.data);
    checkRoundReceipt(game, msg.from, msg.data);
}

/**
 * A majority of the other players can elect a successor. During that loss
 * the original host must not publish a result or shrink the roster into a
 * duel it can award itself. A single straggling packet is not a reunion.
 * @param {Record<string, any>} game
 * @param {Array<{ player: any, steamId: string, authoritySilence: number }>} peers
 * @param {number} present
 * @param {number} now
 */
function checkForPartition(game, peers, present, now) {
    const quietAfter = DEPARTED_AFTER_MS - 2 * SESSION_PULSE_MS;
    if (game._hostPartition && game._hostPartition.round !== game.roundGeneration) game._hostPartition = null;
    if (!game._hostPartition) {
        if (present < 2) return false;
        const quiet = peers.filter(({ player, authoritySilence }) => (
            !isDeparted(player) && authoritySilence >= quietAfter
        ));
        const quorum = Math.floor(present / 2) + 1;
        if (quiet.length < quorum) return false;
        // The highest possible first candidate in a quorum gets its full
        // election step, proof window and three returning pulses plus jitter.
        const latestRank = present - quorum;
        const wait = HOST_GONE_MS + latestRank * ELECTION_STEP_MS + SUCCESSOR_ECHO_MS
            + 5 * SESSION_PULSE_MS - quietAfter;
        // Keep this ballot fixed. A later lobby exit can follow an election
        // on the other side, so it cannot establish who was hosting then.
        game._hostPartition = {
            round: game.roundGeneration,
            quorum,
            since: now,
            until: now + wait,
            checked: now,
            silent: new Map(quiet.map(({ steamId }) => [steamId, null])),
        };
    }
    const hold = game._hostPartition;
    game._partitionRound = game.roundGeneration;
    const catchUp = now + 4 * SESSION_PULSE_MS;
    if (!hold.extended && now - hold.checked > 2 * SESSION_PULSE_MS && catchUp > hold.until) {
        // A suspended process may have a full queue of incoming packets.
        hold.extended = true;
        hold.until = catchUp;
    }
    hold.checked = now;
    peers.forEach(({ steamId, player, authoritySilence }) => {
        if (!hold.silent.has(steamId) || isDeparted(player)) return;
        const heard = now - authoritySilence;
        if (heard <= hold.since || authoritySilence >= 2 * SESSION_PULSE_MS) return;
        const proof = hold.silent.get(steamId);
        if (!proof || heard - proof.start > 4 * SESSION_PULSE_MS) {
            hold.silent.set(steamId, { start: heard, last: heard, count: 1 });
        } else if (heard - proof.last >= SESSION_PULSE_MS / 2) {
            proof.last = heard;
            proof.count += 1;
            if (proof.count >= 3) hold.silent.delete(steamId);
        }
    });
    if (hold.silent.size < hold.quorum) {
        game._hostPartition = null;
        hold.publish?.();
        return game.gamePhase !== 'playing';
    }
    if (now < hold.until) return true;

    return retireHost(game, peers, hold.silent);
}

/**
 * End only this side. Nobody is asked to follow an unverified claimant.
 * @param {Record<string, any>} game
 * @param {Array<{ player: any, steamId: string, authoritySilence: number }>} peers
 * @param {Map<string, unknown>} [silent]
 */
function retireHost(game, peers, silent) {
    const reason = 'partition_lost';
    const { network } = game;
    peers.forEach(({ steamId, player, authoritySilence }) => {
        if (!isDeparted(player) && !silent?.has(steamId) && authoritySilence < SESSION_PULSE_MS * 2) {
            network.sendP2PMessage(steamId, MessageTypes.PLAYER_KICKED, { reason });
        }
    });
    game.isHost = false;
    game.attackRouter.isHost = false;
    network.isHost = false;
    network.hostSteamId = null;
    game.cleanup();
    emitMultiplayerEvent(MULTIPLAYER_EVENTS.KICKED, { reason });
    return true;
}

/**
 * Host: players and watchers silent for DEPARTED_AFTER_MS are gone. A player held after
 * a silence whose packets came back (a blip, not a leave) is back.
 * @param {Record<string, any>} game
 * @param {number} now
 * @param {number} [loadingMs] Allow this much silence after local loading work.
 */
export function noteSilentPeers(game, now, loadingMs = 0) {
    const { network } = game;
    if (typeof network?.peerSilenceMs !== 'function') return;
    const playing = game.gamePhase === 'playing';
    const limit = Math.max(playing ? DEPARTED_AFTER_MS : DEPARTED_IDLE_AFTER_MS, loadingMs);
    const peers = [];
    let missing = 0;
    let present = 0;
    game.players.forEach((player, steamId) => {
        if (steamId === game.localPlayerId) return;
        const silence = network.peerSilenceMs(steamId, now);
        const authoritySilence = network.hostPeerSilenceMs?.(steamId, now) ?? silence;
        peers.push({
            steamId, player, silence, authoritySilence,
        });
        if (isDeparted(player)) return;
        present += 1;
        if (silence > limit - SESSION_PULSE_MS) missing += 1;
    });
    // If a majority went quiet together, it may be this host's connection.
    // Give them the idle grace while the two sides check for a partition.
    // Keep that grace through staggered reconnects, bounded per silent seat.
    if (missing === 0 || !playing) game._partitionRound = null;
    else if (missing * 2 > present) game._partitionRound = game.roundGeneration;
    const partitioned = playing && checkForPartition(game, peers, present, now);
    if (game._resultConfirmation && retryResultCheck(game, sessionTimeMs())) {
        retireHost(game, peers);
        return;
    }
    if (partitioned) return;
    const playerLimit = playing && game._partitionRound === game.roundGeneration
        ? Math.max(DEPARTED_IDLE_AFTER_MS, loadingMs) : limit;
    peers.forEach(({ steamId, player, silence }) => {
        if (!isDeparted(player)) {
            if (silence > playerLimit) game.removePlayer(steamId, 'timeout');
        } else if (player.departedReason === 'timeout' && silence < SESSION_PULSE_MS * 2) {
            welcomeBack(game, steamId, 'reconnect');
        }
    });
    Array.from(game.spectators || []).forEach((steamId) => {
        if (network.peerSilenceMs(steamId, now) > limit) game.removePlayer(steamId, 'timeout');
    });
}

/**
 * Mid-round departure: the player is knocked out and their seat held. The session stays
 * open meanwhile, so the packets after a blip bring them back (noteSilentPeers).
 * @param {Record<string, any>} game
 * @param {Record<string, any>} player
 * @param {string} reason
 */
export function holdDepartedSeat(game, player, reason) {
    retireSeatLock(player);
    player.isDisconnected = true;
    player.departedReason = reason;
    player.heldSince = sessionTimeMs();
    if (!game.isHost) return;
    scheduleSeatRelease(game, player);
    game.broadcastPlayerList();
    if (player.isAlive) knockOutDeparted(game, player);
}

/**
 * A leaver counts as knocked out, credited to whoever attacked them last.
 * @param {Record<string, any>} game
 * @param {Record<string, any>} player
 */
function knockOutDeparted(game, player) {
    const { steamId, lastAttackerId } = player;
    const attacker = lastAttackerId ? game.players.get(lastAttackerId) : null;
    if (player.gameState) player.gameState.isGameOver = true;
    game.fragTracker?.recordDeath(steamId, lastAttackerId || null);
    game._recordNetEvent?.('death', {
        deadSteamId: steamId,
        deadName: player.name,
        killerSteamId: lastAttackerId || null,
        killerName: attacker?.name || null,
        reason: 'departed',
    });
    emitMultiplayerEvent(MULTIPLAYER_EVENTS.PLAYER_TOPPED_OUT, {
        steamId,
        playerName: player.name,
        killer: lastAttackerId || null,
        killerId: lastAttackerId || null,
        killerName: attacker?.name || null,
        isSelfKill: !lastAttackerId,
        isLocal: false,
        departed: true,
    });
}

/** @param {Record<string, any>} player */
export function cancelSeatRelease(player) {
    clearTimeout(player.disconnectTimeout);
    player.disconnectTimeout = null;
}

/**
 * @param {Record<string, any>} game
 * @param {Record<string, any>} player
 */
function scheduleSeatRelease(game, player) {
    cancelSeatRelease(player);
    const elapsed = player.heldSince == null ? 0 : Math.max(0, sessionTimeMs() - player.heldSince);
    const remaining = Math.max(0, DEPARTED_SEAT_HOLD_MS - elapsed);
    player.disconnectTimeout = setTimeout(() => releaseHeldSeat(game, player), Math.ceil(remaining));
}

/**
 * Only the host owns a timer. On promotion inherit existing holds without
 * awarding the departure again, even if the last snapshot predates the KO.
 * @param {Record<string, any>} game
 * @param {Record<string, any>} player
 */
export function resumeHeldSeat(game, player) {
    if (!game.isHost || !isDeparted(player) || player.steamId === game.localPlayerId) return;
    retireSeatLock(player);
    player.isAlive = false;
    if (player.gameState) player.gameState.isGameOver = true;
    scheduleSeatRelease(game, player);
}

/**
 * The hold ran out: free the seat. One who went silent may still be running, so they
 * are told, before their session closes, rather than left talking to nobody.
 * @param {Record<string, any>} game
 * @param {Record<string, any>} player
 */
function releaseHeldSeat(game, player) {
    const { steamId } = player;
    if (game._disposed || !game.isHost || game.players.get(steamId) !== player || !isDeparted(player)) return;
    player.disconnectTimeout = null;
    if (player.departedReason === 'timeout' || player.departedReason === 'p2p_failed') {
        game.network?.sendP2PMessage?.(steamId, MessageTypes.PLAYER_KICKED, { reason: 'connection_lost' });
    }
    game._finalizeRemovePlayer(steamId);
}

/**
 * A held player is back (a new join, or packets after a blip): the seat is theirs again.
 * They still wait for a legal respawn or the next round.
 * @param {Record<string, any>} game
 * @param {string} steamId
 */
export function reclaimHeldSeat(game, steamId) {
    const player = game.players.get(steamId);
    if (!isDeparted(player)) return false;
    cancelSeatRelease(player);
    player.heldSince = null;
    player.isDisconnected = false;
    player.departedReason = null;
    if (!player.isAlive) player.awaitingSpawn = true;
    return true;
}

/** @param {Record<string, any>} game @param {string} steamId @param {string} reason */
export function welcomeBack(game, steamId, reason) {
    if (!reclaimHeldSeat(game, steamId)) return false;
    game.broadcastPlayerList();
    routeFfaResync(game, steamId, reason);
    return true;
}

/**
 * Host: a departure between rounds (the round-over beat) can leave one player. The next
 * round is not started; the match is over and that player wins it.
 * @param {Record<string, any>} game
 */
export function endMatchIfAlone(game) {
    if (!game.isHost || game._disposed || game.gamePhase !== 'finished' || !game._roundRestartTimer) return false;
    const present = presentPlayers(game);
    if (present.length >= 2) return false;
    cancelFfaRoundRestart(game);
    game.fragTracker?.endMatch(present[0] || { steamId: null, name: 'Draw' });
    return true;
}

/**
 * Peer: the host's roster is the roster. Players it no longer lists are gone and its
 * departed flags are adopted. A peer the host no longer lists, once it has been listed,
 * has lost its seat (a silence the host gave up on) and leaves.
 * @param {Record<string, any>} game
 * @param {Array<Record<string, any>>} list
 * @param {unknown} [watchers]
 */
export function adoptHostRoster(game, list, watchers) {
    // A lobby seats eight players (spectators are listed apart). A longer list can only
    // come from a modified host, and each entry would build a game state and a board.
    if (!Array.isArray(list) || list.length > MAX_LOBBY_PLAYERS) return;
    const listed = new Set(list.map((entry) => entry?.steamId).filter(Boolean));
    if (!game.isSpectator && game.localPlayerId) {
        if (listed.has(game.localPlayerId)) {
            game._listedByHost = true;
        } else if (game._listedByHost) {
            emitMultiplayerEvent(MULTIPLAYER_EVENTS.KICKED, { reason: 'connection_lost' });
            return;
        }
    }
    // Only this host-authenticated list can seed viewers on promotion.
    // Bound the fan-out independently of the display count and never allow
    // a viewer identity to overlap a player or become a voting seat.
    if (!game.isSpectator) {
        const viewer = (id) => typeof id === 'string' && /^[a-zA-Z0-9:_-]{1,64}$/.test(id)
            && id !== 'all' && !listed.has(id) && id !== game.network?.hostSteamId && id !== game.localPlayerId;
        const valid = Array.isArray(watchers) && watchers.length <= 64
            && new Set(watchers).size === watchers.length && watchers.every(viewer);
        game.spectators = new Set(valid ? watchers : []);
    }
    list.forEach((entry) => adoptRosterEntry(game, entry));
    Array.from(game.players.keys()).forEach((steamId) => {
        if (listed.has(steamId) || steamId === game.localPlayerId) return;
        const seat = game.players.get(steamId);
        retireSeatLock(seat);
        retirePieceOwner(seat.gameState);
        game.players.delete(steamId);
        game.unifiedLoop?.unregisterPlayer?.(steamId);
    });
}

/**
 * @param {Record<string, any>} game
 * @param {Record<string, any>} entry
 */
function adoptRosterEntry(game, entry) {
    if (!entry?.steamId) return;
    let player = game.players.get(entry.steamId);
    if (!player) {
        game.addPlayer(entry.steamId, entry.name, entry.steamId === game.localPlayerId);
        player = game.players.get(entry.steamId);
        if (!player) return;
        // The host's alive and late-joiner state from the start, so a drop-in is not
        // shown alive and then knocked out before the first snapshot.
        if (entry.isAlive !== undefined) player.isAlive = entry.isAlive;
    } else {
        player.isAlive = entry.isAlive;
    }
    // The first roster may already contain ready players.
    if (entry.isReady !== undefined) player.isReady = entry.isReady === true;
    if (entry.awaitingSpawn !== undefined) player.awaitingSpawn = entry.awaitingSpawn === true;
    // Never ourselves: if the host is holding our seat, our pings are bringing us back.
    const departed = entry.steamId !== game.localPlayerId && entry.isDisconnected === true;
    // Record the first notice on this machine. Repeated rosters and a change
    // of authority cannot restart the full hold or require synchronized clocks.
    if (departed && !isDeparted(player)) player.heldSince = sessionTimeMs();
    if (!departed) player.heldSince = null;
    player.departedReason = null;
    player.isDisconnected = departed;
    const color = peerColor(entry.color);
    if (color) player.color = color;
}
