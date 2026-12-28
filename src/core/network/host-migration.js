// @ts-check
/**
 * Host migration: who takes over when the host is gone, and when nobody should.
 *
 * The host is alive while anything arrives from it (the transport's peer liveness), not
 * only its beat. A peer checks that in every phase:
 * - outside a match (waiting room, countdown, results) a gone host ends the lobby: each
 *   peer leaves, told the host left;
 * - in a match (a round, or the beat after one) the players still present elect a
 *   successor. Candidates are ranked by Steam id, and candidate r claims once r election
 *   steps and a majority of the remaining roster agrees the host is missing.
 *   A claim from a candidate ranked before this peer is taken
 *   even before this peer's own monitor fires, once the host has gone quiet here too.
 *   The successor re-announces itself for a few seconds so that late peers follow, and
 *   takes the old host off its roster as departed (multiplayer/ffa/presence.js).
 * A host that leaves on purpose says so (LOBBY_PLAYER_LEFT), and Steam reports lobby
 * departures, so peers rarely wait out the silence.
 *
 * Before this, host loss was only noticed in a round, an election had no timeout and
 * could pick a departed candidate, a claim counted only if the receiver's own monitor
 * had already fired, and the candidate claimed once: survivors hung or split.
 */

import { createMatchLoadGrace, sessionTimeMs } from './session-time.js';
import { MessageTypes } from './message-types.js';
import { emitMultiplayerEvent, MULTIPLAYER_EVENTS } from '../../events/multiplayer-events.js';

/** Host silence that ends a host mid-match. */
export const HOST_GONE_MS = 5000;
/** Host silence that ends a host outside a match, where a busy host (loading the match) must not close the lobby. */
export const HOST_GONE_IDLE_MS = 15_000;
/** Host silence after which a successor's claim is believed before this peer's own monitor fires. */
export const HOST_SUSPECT_MS = 2000;
/** How long each candidate ranked ahead gets to claim. */
export const ELECTION_STEP_MS = 2000;
/** How long, and how often, a successor re-announces itself. */
export const SUCCESSOR_ECHO_MS = HOST_GONE_MS + 2 * ELECTION_STEP_MS;
const SUCCESSOR_ECHO_EVERY_MS = 1000;
const MONITOR_EVERY_MS = 500;

/** @param {string} a @param {string} b */
function byId(a, b) {
    if (a === b) return 0;
    return a < b ? -1 : 1;
}

export class HostMigration {
    /** @param {Record<string, any>} gameState */
    constructor(gameState) {
        this.gameState = gameState;
        this.network = gameState.network;
        this.isElectionInProgress = false;
        this.electionStartedAt = 0;
        /** @type {string|null} why the election began */
        this.electionReason = null;
        /** @type {string|null} the host being replaced */
        this.goneHostId = null;
        this.ballot = 0;
        this.proposedAt = -Infinity;
        /** @type {string|null} */
        this.votedFor = null;
        this.votedAt = -Infinity;
        /** @type {Set<string>} other candidates that confirmed this election */
        this.witnesses = new Set();
        /** @type {string|null} */
        this.predecessor = null;
        /** @type {{ id: string, previous: string, round: number, until: number }|null} */
        this.recovery = null;
        /** @type {{ timer: ReturnType<typeof setTimeout>, publish: () => void }|null} */
        this.pendingResult = null;
        this.lastReplyAt = -Infinity;
        /** @type {{ id: string, successor: string, round: number, until: number }|null} */
        this.contactReply = null;
        /** @type {ReturnType<typeof setInterval>|null} */
        this.monitorInterval = null;
        /** @type {ReturnType<typeof setInterval>|null} */
        this.echoTimer = null;
    }

    /** Watch the host (peers only). */
    startMonitoring() {
        if (this.gameState.isHost) return;
        this.stopMonitoring();
        const loading = createMatchLoadGrace(this.gameState, MONITOR_EVERY_MS);
        this.monitorInterval = setInterval(() => {
            const since = loading();
            const now = sessionTimeMs();
            if (since === null || this.hostSilenceMs(now) > now - since) this.check(now);
        }, MONITOR_EVERY_MS);
    }

    stopMonitoring() {
        if (this.monitorInterval) clearInterval(this.monitorInterval);
        this.monitorInterval = null;
    }

    /** Stop everything this migration runs (the game state is going away). */
    dispose() {
        this.stopMonitoring();
        this._cancelResult();
        if (this.echoTimer) clearInterval(this.echoTimer);
        this.echoTimer = null;
    }

    /**
     * Milliseconds since anything arrived from the host (0 on a transport that cannot
     * tell: such a host is never taken for gone).
     * @param {number} now
     * @param {string|null} [hostId]
     */
    hostSilenceMs(now, hostId = this.network.hostSteamId) {
        if (!hostId || typeof this.network.peerSilenceMs !== 'function') return 0;
        return this.network.peerSilenceMs(hostId, now);
    }

    /** A round is on, or the beat after one: the match goes on without its host. */
    matchInProgress() {
        const game = this.gameState;
        return game.gamePhase === 'playing'
            || (game.gamePhase === 'finished' && game.lastMatchResults?.isGameOver !== true);
    }

    /** @param {number} now */
    check(now) {
        const game = this.gameState;
        if (game.isHost || game._disposed || game.handshakeComplete !== true) return;
        // Tell the transport while the host looks gone mid-match, by the test a claim is
        // believed by: only then does it take a session from the player taking over.
        this.network.setHostSuspected?.(this.matchInProgress()
            && (this.isElectionInProgress || this.hostSilenceMs(now) >= HOST_SUSPECT_MS));
        if (this.isElectionInProgress) {
            this._advanceElection(now);
            return;
        }
        const limit = this.matchInProgress() ? HOST_GONE_MS : HOST_GONE_IDLE_MS;
        if (this.hostSilenceMs(now) > limit) this.onHostGone('timeout', now);
    }

    /**
     * The host is gone: elect a successor if a match is on, else leave.
     * @param {string} reason
     * @param {number} [now]
     */
    onHostGone(reason, now = sessionTimeMs()) {
        const game = this.gameState;
        if (game.isHost || game._disposed) return;
        // A failed local P2P session says nothing about the other players' links.
        // Leave the normal silence monitor in charge while the round is live.
        if (reason === 'p2p_failed' && this.matchInProgress()) return;
        if (this.isElectionInProgress) {
            if (reason !== 'timeout' && this.electionReason === 'timeout') {
                this.electionReason = reason;
                this._advanceElection(now);
            }
            return;
        }
        game._recordNetEvent?.('host_lost', { hostId: this.network.hostSteamId, reason, phase: game.gamePhase });
        if (!this.matchInProgress()) {
            this._leave(reason);
            return;
        }
        console.warn(`⚠️ Host gone (${reason}): electing a successor`);
        this.isElectionInProgress = true;
        this.proposedAt = -Infinity;
        this.electionStartedAt = now;
        this.electionReason = reason;
        this.goneHostId = this.network.hostSteamId;
        this.network.setHostSuspected?.(true); // before a claim is sent or one arrives
        this._advanceElection(now);
    }

    /** Players still present who could host, in claim order; the gone host is not one. */
    candidates() {
        const gone = this.goneHostId ?? this.network.hostSteamId;
        return Array.from(this.gameState.players?.values?.() || [])
            .filter((player) => player?.steamId && player.isDisconnected !== true && player.steamId !== gone)
            .map((player) => String(player.steamId))
            .sort(byId);
    }

    _getExpectedHostCandidateId() {
        return this.candidates()[0] ?? null;
    }

    /** @param {number} now */
    _advanceElection(now) {
        const waited = now - this.electionStartedAt;
        // Silence, not a leave: the host speaking again before anyone claimed was a blip.
        if (this.electionReason === 'timeout' && this.goneHostId
            && this.hostSilenceMs(now, this.goneHostId) < Math.max(waited, HOST_SUSPECT_MS)) {
            this.isElectionInProgress = false;
            this.goneHostId = null;
            this.network.setHostSuspected?.(false);
            return;
        }
        const candidates = this.candidates();
        const rank = candidates.indexOf(String(this.gameState.localPlayerId));
        if (waited > Math.max(10_000, (candidates.length + 1) * ELECTION_STEP_MS)) {
            this._leave(this.electionReason);
            return;
        }
        if (rank < 0 || waited < rank * ELECTION_STEP_MS) return;
        if (candidates.length === 1) {
            // A confirmed exit forfeits a duel. An isolated computer cannot award
            // itself a win just because it has not heard from the opponent.
            if (this.electionReason !== 'timeout') this.claimHost();
            return;
        }
        if (now - this.votedAt < ELECTION_STEP_MS) return;
        if (now - this.proposedAt >= ELECTION_STEP_MS) {
            this.proposedAt = now;
            this.ballot += 1;
            this.witnesses.clear();
        }
        this._seedMigrationPeersFromRoster();
        this.network.broadcastToAll(MessageTypes.GAME_HOST_MIGRATION_CLAIM, {
            election: 'probe',
            candidate: this.gameState.localPlayerId,
            previousHostId: this.goneHostId,
            roundGeneration: this.gameState.roundGeneration,
            migrationEpoch: this.gameState.migrationEpoch || 0,
            ballot: this.ballot,
            preparedResult: this.gameState._preparedResult?.recordId,
        });
    }

    /**
     * Probe and witness travel as peer traffic, before any authority changes.
     * Each side must have missed the same host in the same round. Replies count
     * only once per sender and cannot carry over to another outage.
     * @param {string | undefined} sender
     * @param {Record<string, any>} data
     */
    _handleBallot(sender, data) {
        const game = this.gameState;
        if (!sender || sender === game.localPlayerId || game.isHost || game._disposed
            || !game.handshakeComplete || !this.matchInProgress()
            || data.previousHostId !== this.network.hostSteamId
            || data.roundGeneration !== game.roundGeneration
            || data.migrationEpoch !== (game.migrationEpoch || 0)
            || !Number.isSafeInteger(data.ballot) || data.ballot < 1) return;
        const candidates = this.candidates();
        if (!candidates.includes(sender) || !candidates.includes(game.localPlayerId)) return;
        const now = sessionTimeMs();
        const departed = this.isElectionInProgress && this.electionReason !== 'timeout';
        if (!departed && this.hostSilenceMs(now) < HOST_SUSPECT_MS) return;
        if (data.election === 'probe') {
            // Every election quorum intersects a confirmed delivery. A
            // witness holding that result can only back a candidate who
            // received it from the host too. No scores travel in ballots.
            const prepared = game._preparedResult;
            if (sender !== data.candidate || (prepared && data.preparedResult !== prepared.recordId)) return;
            if (!this.acceptsSuccessor(sender, sender, now)) {
                // A higher-ranked candidate missing the result must yield
                // after its own slot to a holder who can complete the round.
                if (prepared || typeof data.preparedResult !== 'string'
                    || !this.acceptsLateEcho(sender, { ...data, newHostId: sender })) return;
            }
            // Do not back competing candidates (including ourselves) in one
            // election step, even when both sets of probes arrive together.
            if (sender !== this.votedFor && now - this.votedAt < ELECTION_STEP_MS) return;
            this.votedFor = sender;
            this.votedAt = now;
            this.proposedAt = -Infinity;
            this.network.sendP2PMessage(sender, MessageTypes.GAME_HOST_MIGRATION_CLAIM, {
                election: 'witness',
                candidate: sender,
                previousHostId: this.network.hostSteamId,
                roundGeneration: game.roundGeneration,
                migrationEpoch: game.migrationEpoch || 0,
                ballot: data.ballot,
            });
            return;
        }
        if (data.election !== 'witness' || data.candidate !== game.localPlayerId
            || !this.isElectionInProgress || data.ballot !== this.ballot
            || now - this.proposedAt >= ELECTION_STEP_MS) return;
        if (!departed && this.hostSilenceMs(now) < now - this.electionStartedAt) return;
        this.witnesses.add(sender);
        if (this.witnesses.size + 1 > candidates.length / 2) this.claimHost();
    }

    /**
     * An isolated earlier candidate can miss an entire election step. Once its
     * own slot has expired it can follow a later candidate's same-round echo.
     * @param {string} sender
     * @param {Record<string, any>} data
     */
    acceptsLateEcho(sender, data) {
        if (!this.isElectionInProgress || this.gameState.isHost || sender !== data?.newHostId
            || data.previousHostId !== this.goneHostId || !this.matchInProgress()
            || data.roundGeneration !== this.gameState.roundGeneration) return false;
        const candidates = this.candidates();
        const rank = candidates.indexOf(sender);
        const own = candidates.indexOf(this.gameState.localPlayerId);
        const now = sessionTimeMs();
        return own >= 0 && rank > own && now - this.electionStartedAt >= rank * ELECTION_STEP_MS
            && (this.electionReason !== 'timeout' || this.hostSilenceMs(now) >= HOST_GONE_MS);
    }

    /**
     * @param {string|null} [hostGone] why the host is gone: a session that failed or fell silent
     *   may be this computer's relay network instead (ui/online-session-exit.js)
     */
    _leave(hostGone = null) {
        this.isElectionInProgress = false;
        this.stopMonitoring();
        emitMultiplayerEvent(MULTIPLAYER_EVENTS.KICKED, { reason: 'host_left', hostGone });
    }

    /**
     * Whether a peer naming itself the new host is believed: it is a present candidate,
     * none ranked before it is this peer, and the host is gone here too (an election is
     * on, or the host has been quiet for HOST_SUSPECT_MS). A healthy host cannot be
     * displaced.
     * @param {string|null|undefined} senderId
     * @param {string|null|undefined} newHostId
     * @param {number} [now]
     */
    acceptsSuccessor(senderId, newHostId, now = sessionTimeMs()) {
        const game = this.gameState;
        if (!senderId || senderId !== newHostId || game.isHost) return false;
        if (senderId === this.network.hostSteamId) return true;
        const candidates = this.candidates();
        const rank = candidates.indexOf(String(newHostId));
        const ownRank = candidates.indexOf(String(game.localPlayerId));
        if (rank < 0 || (ownRank >= 0 && ownRank < rank)) return false;
        return this.isElectionInProgress || this.hostSilenceMs(now) >= HOST_SUSPECT_MS;
    }

    /**
     * Follow a new host.
     * @param {string} newHostId
     * @param {string} source
     * @param {string} [recoveryId]
     */
    adoptHost(newHostId, source, recoveryId) {
        const game = this.gameState;
        const previousHostId = this.network.hostSteamId;
        this.isElectionInProgress = false;
        this.goneHostId = null;
        this.votedAt = -Infinity;
        if (previousHostId === newHostId) return;
        this._rememberTimeout(previousHostId, recoveryId);
        console.log(`🗳️ Following the new host ${newHostId}`);
        this.network.hostSteamId = newHostId;
        this.network.reconcileLobbyOwner?.(newHostId);
        game.onHostAuthorityChanged?.({ previousHostId, newHostId, source });
        if (game.localPlayerId !== newHostId) {
            game.isHost = false;
            this.network.isHost = false;
            this.startMonitoring();
            // A follower hears of the change too, so every player can be told who hosts now
            // (the new host announces its own in becomeHost). The first host is no change.
            if (previousHostId) {
                emitMultiplayerEvent(MULTIPLAYER_EVENTS.HOST_MIGRATED, { newHostId, previousHostId });
            }
        }
    }

    /**
     * Match nonces span rematches. Even a correctly ordered envelope may carry
     * an announcement from an earlier round or about an already retired host.
     * @param {string|undefined} sender
     * @param {Record<string, any>|undefined} data
     */
    matchesElection(sender, data) {
        const { roundGeneration } = this.gameState;
        if (roundGeneration === undefined) return true;
        return data?.roundGeneration === roundGeneration
            && (data?.previousHostId === this.network.hostSteamId || sender === this.network.hostSteamId);
    }

    /** @param {{from?: string, data?: Record<string, any>}} msg */
    handleClaim(msg) {
        const game = this.gameState;
        if (msg?.data?.election !== undefined) {
            this._handleBallot(msg.from, msg.data);
            return;
        }
        const newHostId = msg?.data?.newHostId;
        if (!this.matchesElection(msg?.from, msg?.data) || !this.acceptsSuccessor(msg?.from, newHostId)) {
            console.warn(`🗳️ Ignoring host claim from ${msg?.from} (claimed ${newHostId})`);
            return;
        }
        if (game._acceptMigrationEpoch
            && !game._acceptMigrationEpoch(msg.data?.migrationEpoch, { source: 'migration_claim', from: msg.from })) {
            console.warn(`Ignoring host claim from ${msg.from}: stale migration epoch ${msg.data?.migrationEpoch}`);
            return;
        }
        this.adoptHost(newHostId, 'migration_claim', msg.data?.recoveryId);
    }

    /**
     * Only a timeout can leave two live authorities. A confirmed departure
     * never opens this short, round-specific return path.
     * @param {string} previous
     * @param {string} [id]
     */
    _rememberTimeout(previous, id) {
        this._cancelResult();
        this.recovery = typeof id === 'string' && id.length > 0 && id.length <= 64
            ? {
                previous, id, round: this.gameState.roundGeneration, until: sessionTimeMs() + SUCCESSOR_ECHO_MS,
            } : null;
    }

    _cancelResult() {
        if (this.pendingResult) clearTimeout(this.pendingResult.timer);
        this.pendingResult = null;
    }

    /** @param {string} steamId */
    confirmDeparture(steamId) {
        const { gameState: game, recovery, pendingResult } = this;
        if (!game.isHost || !recovery || steamId !== recovery.previous) return;
        this._cancelResult();
        this.recovery = null;
        if (!game._disposed && game.gamePhase === 'playing' && game.roundGeneration === recovery.round) {
            pendingResult?.publish();
        }
    }

    /**
     * A temporary predecessor knockout can decide a match. Publish the first
     * outcome only after the return check closes. Until then both authorities
     * must still speak about the same live round to accept a valid answer.
     * @param {() => void} publish
     */
    deferResult(publish) {
        const { gameState: game, recovery } = this;
        const now = sessionTimeMs();
        if (!recovery || !game.isHost || game.gamePhase !== 'playing'
            || game.roundGeneration !== recovery.round || recovery.until < now) return false;
        if (!this.pendingResult) {
            const timer = setTimeout(() => {
                if (this.recovery === recovery) this.confirmDeparture(recovery.previous);
            }, recovery.until - now + 1);
            this.pendingResult = { timer, publish };
        }
        return true;
    }

    /**
     * A self-identifying successor asks the original host if it still runs
     * this round. Only the original can answer. A heartbeat or a delayed
     * snapshot alone cannot undo a promotion.
     * @param {{from?: string, data?: Record<string, any>}} msg
     */
    handleContact({ from, data }) {
        const game = this.gameState;
        if (!from || !data || game._disposed || !game.handshakeComplete || game.gamePhase !== 'playing'
            || from === game.localPlayerId || data.newHostId !== from
            || data.otherHostId !== this.network.hostSteamId || data.roundGeneration !== game.roundGeneration
            || typeof data.recoveryId !== 'string' || !data.recoveryId || data.recoveryId.length > 64) return;
        const now = sessionTimeMs();
        if (data.check === true) {
            const player = game.players.get(from);
            if (!game.isHost || !player || player.isDisconnected
                || now - this.lastReplyAt < SUCCESSOR_ECHO_EVERY_MS / 2) return;
            this.contactReply = {
                id: data.recoveryId,
                successor: from,
                round: game.roundGeneration,
                // A follower can reconnect well after the successor stepped down.
                // It still checks its own original deadline and ticket before adopting.
                until: now + SUCCESSOR_ECHO_MS,
            };
            this.repeatContactReply(now);
            return;
        }
        const ticket = this.recovery;
        if (data.check !== false || !ticket || ticket.id !== data.recoveryId || ticket.previous !== from
            || ticket.round !== game.roundGeneration || ticket.until < now) return;
        if (game._migrationEpochEnabled && data.migrationEpoch !== game.migrationEpoch - 1) return;
        const wasHost = game.isHost;
        if (this.echoTimer) clearInterval(this.echoTimer);
        this.echoTimer = null;
        if (game._migrationEpochEnabled) game.migrationEpoch = data.migrationEpoch;
        this.adoptHost(from, 'partition_recovered');
        game.restoreAfterPartition(wasHost, data.simulationClock);
    }

    /**
     * The successor stops probing as soon as it steps down. Repeat the
     * response on the normal pulse for followers that reconnect later.
     * @param {number} [now]
     */
    repeatContactReply(now = sessionTimeMs()) {
        const game = this.gameState;
        const reply = this.contactReply;
        if (!reply || now - this.lastReplyAt < SUCCESSOR_ECHO_EVERY_MS / 2) return;
        if (now > reply.until || game.gamePhase !== 'playing' || game.roundGeneration !== reply.round
            || !game.isHost || game._disposed) {
            this.contactReply = null;
            return;
        }
        this.lastReplyAt = now;
        this.network.broadcastToAll(MessageTypes.GAME_HOST_MIGRATION_CONTACT, {
            check: false,
            newHostId: game.localPlayerId,
            otherHostId: reply.successor,
            roundGeneration: reply.round,
            recoveryId: reply.id,
            migrationEpoch: game.migrationEpoch || 0,
            simulationClock: game.matchConfig?.simulationClock,
        });
        // The download carries the live boards. Departed flags belong to
        // the roster and may still mark the original host as gone.
        game.broadcastPlayerList();
    }

    claimHost() {
        const game = this.gameState;
        const migrationEpoch = game.prepareMigrationClaim?.() ?? game.migrationEpoch ?? 0;
        console.log('👑 Claiming host');
        const recoveryId = this.electionReason === 'timeout' && game.gamePhase === 'playing'
            ? `${Date.now()}-${this.ballot}` : undefined;
        this._rememberTimeout(this.goneHostId ?? this.network.hostSteamId, recoveryId);

        // A peer normally receives only host traffic, so its transport map may not
        // contain the other roster peers. Seed those known identities before the
        // one permitted peer broadcast; otherwise real Steam sends CLAIM/SYNC only
        // to the retired host while mock BroadcastChannel tests falsely pass.
        this._seedMigrationPeersFromRoster();

        this.network.broadcastToAll(MessageTypes.GAME_HOST_MIGRATION_CLAIM, {
            newHostId: game.localPlayerId,
            previousHostId: this.goneHostId ?? this.network.hostSteamId,
            roundGeneration: game.roundGeneration,
            recoveryId,
            migrationEpoch,
        });
        this.becomeHost(migrationEpoch);
    }

    _seedMigrationPeersFromRoster() {
        if (!(this.network.connectedPeers instanceof Map)
            || !(this.gameState.players instanceof Map)) return;

        this.gameState.players.forEach((player, rosterId) => {
            const steamId = player?.steamId || rosterId;
            if (!steamId
                || steamId === this.gameState.localPlayerId
                || steamId === this.goneHostId
                || player?.isDisconnected
                || this.network.connectedPeers.has(steamId)) return;

            this.network.connectedPeers.set(steamId, {
                steamId,
                name: player?.name,
                migrationSeeded: true,
            });
        });
        // Viewers need the same announcement and snapshots. They never
        // appear in candidates(), count towards quorum, or send a vote.
        this.gameState.spectators?.forEach((steamId) => {
            if (!this.network.connectedPeers.has(steamId)) {
                this.network.connectedPeers.set(steamId, { steamId, migrationSeeded: true });
            }
        });
    }

    /** @param {number|null} [migrationEpoch] */
    becomeHost(migrationEpoch = null) {
        const game = this.gameState;
        const goneHostId = this.goneHostId ?? this.network.hostSteamId;
        this.predecessor = goneHostId;
        this.electionRound = game.roundGeneration;
        this.stopMonitoring();
        this.isElectionInProgress = false;
        this.goneHostId = null;

        if (game._migrationEpochEnabled) {
            const epoch = Number.isFinite(Number(migrationEpoch))
                ? migrationEpoch
                : game.prepareMigrationClaim?.() ?? game.migrationEpoch ?? 0;
            game.migrationEpoch = Number(epoch) || 0;
        }

        // A prior transport contact is not membership. Install just the
        // current roster before promotion can resume an interrupted attack.
        this.network.seedNegotiatedProtocolPeers?.(game.players?.keys?.() || []);
        this.network.seedNegotiatedProtocolPeers?.(game.spectators?.keys?.() || []);
        game.promoteToHost?.();
        console.log('🚀 Migration complete. I am now the host.');

        // Assert authority, then keep saying so for a few seconds: a peer whose monitor
        // fires late follows the first one it gets. The state follows as a binary
        // keyframe. A JSON world snapshot in the announcement (about 100 KB at 8 players)
        // was over Steam's packet cap, so every survivor dropped it (audit NET-08).
        this._announceSuccession();
        game.broadcastGameState?.();
        if (this.echoTimer) clearInterval(this.echoTimer);
        let echoes = Math.floor(SUCCESSOR_ECHO_MS / SUCCESSOR_ECHO_EVERY_MS);
        this.echoTimer = setInterval(() => {
            echoes -= 1;
            if (echoes < 0 || game._disposed || !game.isHost) {
                if (this.echoTimer) clearInterval(this.echoTimer);
                this.echoTimer = null;
                return;
            }
            this._announceSuccession();
        }, SUCCESSOR_ECHO_EVERY_MS);

        // The host replaced is gone: knocked out with its seat held, or off the roster.
        if (goneHostId && goneHostId !== game.localPlayerId) game.removePlayer?.(goneHostId, 'host_lost');
        if (game._preparedResult) game.fragTracker.inheritPreparedResult();

        emitMultiplayerEvent(MULTIPLAYER_EVENTS.HOST_MIGRATED, {
            newHostId: game.localPlayerId,
        });
    }

    _announceSuccession() {
        const game = this.gameState;
        this.network.broadcastToAll(MessageTypes.GAME_HOST_MIGRATION_SYNC, {
            newHostId: game.localPlayerId,
            migrationEpoch: game.migrationEpoch || 0,
            previousHostId: this.predecessor,
            roundGeneration: this.electionRound,
            recoveryId: this.recovery?.id,
            simulationClock: game.matchConfig?.simulationClock,
        });
        const ticket = this.recovery;
        if (ticket && ticket.round === game.roundGeneration && sessionTimeMs() <= ticket.until) {
            this.network.sendUnreliable(ticket.previous, MessageTypes.GAME_HOST_MIGRATION_CONTACT, {
                check: true,
                newHostId: game.localPlayerId,
                otherHostId: ticket.previous,
                roundGeneration: game.roundGeneration,
                recoveryId: ticket.id,
            });
        }
    }
}
