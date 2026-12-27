import { emitMultiplayerEvent, MULTIPLAYER_EVENTS } from '../../events/multiplayer-events.js';
import { applyMatchLevelRule } from './match-level-rule.js';
import { acknowledgeResult } from './ffa/result-confirmation.js';
import { mergeHostMatchConfig } from './ffa/host-match-config.js';

/**
 * A round that a knock-out ends holds this long before the next one starts, so the
 * knocked-out board drains, its Out card rises and every client says who took the round
 * (OnlineMultiplayerMode). It used to restart at once: the last knock-out of a round —
 * every knock-out in a duel — never showed.
 */
export const ROUND_OVER_BEAT_MS = 2400;

/** Parse one host-stamped, non-negative FFA round generation. */
export function parseFfaRoundGeneration(value) {
    const generation = Number(value);
    return Number.isSafeInteger(generation) && generation >= 0 ? generation : null;
}

/** Accept only a strict host round advance for a board-reset lifecycle event. */
export function readFfaRoundAdvance(currentGeneration, incomingGeneration) {
    const current = parseFfaRoundGeneration(currentGeneration) ?? 0;
    const incoming = parseFfaRoundGeneration(incomingGeneration);
    return incoming !== null && incoming > current ? incoming : null;
}

/**
 * Canonicalize the legacy FFA LCG seed before any lifecycle mutation. Numeric
 * strings remain accepted because the legacy seededRandom seam historically
 * coerced them with Number(); all live state and new wire output use numbers.
 * @param {unknown} value
 * @returns {number|null}
 */
export function normalizeFfaRoundSeed(value) {
    let numeric = null;
    if (typeof value === 'number') {
        numeric = value;
    } else if (typeof value === 'string' && value.trim().length > 0) {
        numeric = Number(value);
    }
    if (!Number.isFinite(numeric)) return null;
    return Object.is(numeric, -0) ? 0 : numeric;
}

const isCount = (value) => Number.isSafeInteger(value) && value >= 0;

const isLineClock = (value) => Number.isSafeInteger(value) && value > 0 && value <= 15;

/**
 * @typedef {{score: number, lines: number, level: number, piecesPlaced?: number,
 *     linesUntilNextLevel?: number}} RoundCarry
 */

/**
 * Each player's score, lines, piece count and level as the host counts them, carried into the next
 * round. A peer's own board can end a round one lock apart from the host's copy of it;
 * keeping its own totals left the two a lock bonus apart for the whole next round.
 * @param {any} game the host's FFA game state
 * @returns {Record<string, RoundCarry>}
 */
export function roundCarryTotals(game) {
    /** @type {Record<string, RoundCarry>} */
    const totals = {};
    game?.players?.forEach?.((player, steamId) => {
        const gs = player?.gameState;
        if (gs) totals[steamId] = readRoundCarry(null, steamId, gs, game.matchConfig);
    });
    return totals;
}

/**
 * The totals a player carries into the next round: the host's when it sent valid ones,
 * else this board's own.
 * @param {unknown} totals the restart's `totals`
 * @param {string} steamId
 * @param {RoundCarry} gameState
 * @param {{gameType?: string, levelProgression?: boolean}} [config]
 * @returns {RoundCarry}
 */
export function readRoundCarry(totals, steamId, gameState, config) {
    // Respawns reset their level. Survivor carries fractional progress as
    // well as the level, even when the peer was one clear behind at KO.
    const carryClock = config?.gameType === 'survivor' && config.levelProgression === true;
    /** @type {RoundCarry} */
    const own = { score: gameState.score, lines: gameState.lines, level: gameState.level };
    if (isCount(gameState.piecesPlaced)) own.piecesPlaced = gameState.piecesPlaced;
    if (carryClock && isLineClock(gameState.linesUntilNextLevel)) {
        own.linesUntilNextLevel = gameState.linesUntilNextLevel;
    }
    const host = totals && typeof totals === 'object' ? totals[steamId] : null;
    if (!host || !isCount(host.score) || !isCount(host.lines) || !isCount(host.level) || host.level < 1) {
        return own;
    }
    if (isCount(host.piecesPlaced)) own.piecesPlaced = host.piecesPlaced;
    if (carryClock && isLineClock(host.linesUntilNextLevel)) own.linesUntilNextLevel = host.linesUntilNextLevel;
    return {
        ...own, score: host.score, lines: host.lines, level: host.level,
    };
}

/** Validate and apply one peer-side host restart command. */
export function handleFfaRoundRestart(game, msg) {
    if (game?.isHost) return false;
    if (!game?._isFromHost?.(msg)) {
        game?._rejectSpoof?.('GAME_ROUND_RESTART', msg);
        return false;
    }
    const roundSeed = normalizeFfaRoundSeed(msg.data?.newSeed);
    if (roundSeed === null) return false;
    const generation = readFfaRoundAdvance(
        game.roundGeneration,
        msg.data?.roundGeneration,
    );
    if (generation === null) return false;
    game.performRoundRestart({
        ...msg.data,
        newSeed: roundSeed,
        roundGeneration: generation,
    });
    return true;
}

/** Host: drop a pending round restart (a new match, a full restart, teardown). */
export function cancelFfaRoundRestart(game) {
    if (game?._roundRestartTimer) {
        clearTimeout(game._roundRestartTimer);
        game._roundRestartTimer = null;
    }
}

/**
 * Host: start the next round after the round-over beat. The finished round's boards stay
 * as they ended; the restart is fenced to this round and to a live, still-hosting state.
 * @returns {boolean} whether a restart was scheduled
 */
export function scheduleFfaRoundRestart(game, delayMs = ROUND_OVER_BEAT_MS) {
    if (!game?.isHost) return false;
    cancelFfaRoundRestart(game);
    const generation = game.roundGeneration;
    // The session pulse beats through the pause (ffa/presence.js).
    game._roundRestartTimer = setTimeout(() => {
        game._roundRestartTimer = null;
        if (!game.isHost || game._disposed || game.roundGeneration !== generation
            || game.gamePhase !== 'finished') return;
        game.restartMatch();
    }, Math.max(0, Number(delayMs) || 0));
    return true;
}

// The successor can have advanced past the last winning frame too.
export function applyFinalStandings(game, finalStats) {
    if (Array.isArray(finalStats)) {
        // Keep this computer's line count separate from the host's public
        // standings. The same Survivor round may later become a match result
        // if everyone else leaves, so capture only the first reconciliation.
        const lines = game.getLocalPlayer?.()?.gameState?.lines;
        if (Number.isFinite(lines) && (!game._localLinesAtFinish
            || game._localLinesAtFinish.roundGeneration !== game.roundGeneration)) {
            game._localLinesAtFinish = { roundGeneration: game.roundGeneration, lines };
        }
        finalStats.forEach((stats) => {
            const player = game.players.get(stats?.steamId);
            if (!player) return;
            if (typeof stats.isAlive === 'boolean') player.isAlive = stats.isAlive;
            for (const key of ['frags', 'deaths', 'attacksSent', 'attackLinesSent']) {
                if (isCount(stats[key])) player[key] = stats[key];
            }
            if (player.gameState) {
                if (Number.isSafeInteger(stats.lines)) player.gameState.lines = stats.lines;
                if (Number.isSafeInteger(stats.score)) player.gameState.score = stats.score;
                // A peer can predict one last lock, level or blocked spawn
                // while the result travels. Respawns reset level progress,
                // so lifetime lines alone cannot restore the host's clock.
                if (typeof stats.isAlive === 'boolean') player.gameState.isGameOver = !stats.isAlive;
                if (isCount(stats.piecesPlaced)) player.gameState.piecesPlaced = stats.piecesPlaced;
                if (isCount(stats.level) && stats.level > 0) {
                    applyMatchLevelRule(player.gameState, game.matchConfig, stats.level);
                }
                if (isLineClock(stats.linesUntilNextLevel)) {
                    player.gameState.linesUntilNextLevel = stats.linesUntilNextLevel;
                }
            }
        });
    }
}

function retireRoundStart(game) {
    // A delayed GO or its fallback timer cannot reopen a finished round.
    game.hideCountdownOverlay?.();
    clearTimeout(game._readyBarrierTimer);
    game._readyBarrierTimer = null;
    game._pendingRoundStart = null;
}

/** A client can leave results without ever receiving the result packet. */
export function hasFfaReturnedToLobby(game) {
    return isCount(game._lobbyReturnGeneration) && game._lobbyReturnGeneration === game.roundGeneration;
}

export function isFfaRoundClosed(game) {
    return Boolean(game.lastMatchResults) || hasFfaReturnedToLobby(game);
}

/** A peer may have missed the host's result and still be simulating. */
export function returnFfaToLobby(game) {
    if (hasFfaReturnedToLobby(game)) return;
    game._resultConfirmation = null;
    game._preparedResult = null;
    game._lobbyReturnGeneration = game.roundGeneration;
    game._lastLobbyStartGeneration = game.roundGeneration;
    retireRoundStart(game);
    cancelFfaRoundRestart(game);
    if (game.gamePhase !== 'finished') {
        game.gamePhase = 'finished';
        game.stopGameLoop?.();
        game.stopStateSyncLoop?.();
    }
    game.gamePhase = 'waiting';
    game.winner = null;
    // The host broadcasts a cleared roster. A late return may arrive
    // after that roster and even after someone else has become ready.
    if (game.isHost) game.resetReadyStates?.();
}

/** A delayed return must not tear down the next match or reset a ready seat. */
export function handleFfaLobbyReturn(game, msg) {
    if (game._disposed || game.isHost || !msg?.from || msg.from !== game.network.hostSteamId) return;
    const generation = msg.data?.roundGeneration;
    if (!isCount(generation) || generation < game.roundGeneration) return;
    if (generation > game.roundGeneration) {
        // The host can finish a round whose start this client never received.
        game.roundGeneration = generation;
        game.lastMatchResults = null;
        game.network.resetSnapshotBaselines?.();
    }
    if (hasFfaReturnedToLobby(game)) return;
    returnFfaToLobby(game);
    emitMultiplayerEvent(MULTIPLAYER_EVENTS.RETURNED_TO_LOBBY, { gameState: game });
}

/**
 * Only the host that delivered this outcome can release it. Missing the
 * release or the data is repaired by normal result redelivery on a ping.
 */
export function handleFfaResultCommit(game, { from, data }) {
    const prepared = game._preparedResult;
    if (!prepared || !data || from !== game.network.hostSteamId
        || data.migrationEpoch !== (game.migrationEpoch || 0)
        || data.roundGeneration !== game.roundGeneration || prepared.roundGeneration !== game.roundGeneration
        || data.recordId !== prepared.recordId) return;
    handleFfaMatchEnd(game, { from, data: prepared });
}

/**
 * Peer: the host ended the match, or only the round (GAME_MATCH_END). Either way the
 * board stops; a match over shows the results, a round over its outcome until the
 * host's restart arrives.
 */
export function handleFfaMatchEnd(game, msg) {
    if (game._disposed || game.isHost) return;
    const { recovery, confirmationId, ...data } = msg?.data || {};
    if (confirmationId !== undefined) {
        // The host may have reached only this follower. Acknowledge receipt
        // without ending the round, displaying the winner or saving a record.
        if (!msg.from || msg.from !== game.network.hostSteamId || game.gamePhase !== 'playing'
            || game.hostMigration?.isElectionInProgress || game.lastMatchResults
            || !isCount(confirmationId) || !confirmationId || data.roundGeneration !== game.roundGeneration
            || typeof data.recordId !== 'string' || !Array.isArray(data.finalStats)
            || typeof data.isGameOver !== 'boolean') return;
        game._preparedResult = data;
        acknowledgeResult(game, msg.from, confirmationId);
        return;
    }
    if (data.roundGeneration !== undefined && data.roundGeneration !== game.roundGeneration) {
        // Only the current host can repair an entire missed round. The
        // ordinary result path still requires the exact current generation.
        const seed = normalizeFfaRoundSeed(recovery?.sharedSeed);
        if (!msg.from || msg.from !== game.network.hostSteamId || seed === null
            || !isCount(data.roundGeneration) || data.roundGeneration <= game.roundGeneration
            || !Array.isArray(data.finalStats) || typeof data.isGameOver !== 'boolean') return;
        game.roundGeneration = data.roundGeneration;
        game._lastLobbyStartGeneration = data.roundGeneration;
        game.sharedSeed = seed;
        game.matchConfig = mergeHostMatchConfig(game.matchConfig, recovery.config);
        game.network.resetSnapshotBaselines?.();
        game.lastMatchResults = null;
    }
    if (hasFfaReturnedToLobby(game)) return;
    // A departure during the Survivor beat can turn a round win into a match win.
    // Accept that promotion once. Replays must not replace the results or reopen the lobby.
    if (game.lastMatchResults && (game.lastMatchResults.isGameOver || !data.isGameOver)) return;
    game._preparedResult = null;
    const winnerName = data.winnerName || 'Draw';
    console.log(`🎊 MATCH OVER! Winner: ${winnerName}`);

    retireRoundStart(game);
    game.gamePhase = 'finished';
    game.winner = data.winner
        ? (game.players.get(data.winner) || { steamId: data.winner, name: winnerName })
        : { steamId: null, name: winnerName };
    game.lastMatchResults = data;
    // The host stops snapshots before announcing a result. The last playing frame
    // can predate the final elimination, even on a connection without packet loss.
    applyFinalStandings(game, data.finalStats);

    game.stopGameLoop();
    game.stopStateSyncLoop();

    if (data.isGameOver) {
        emitMultiplayerEvent(MULTIPLAYER_EVENTS.GAME_OVER, {
            winner: game.winner,
            winnerName,
            recordId: data.recordId,
            finalStats: data.finalStats || [],
            endCondition: data.endCondition,
            endConditionValue: data.endConditionValue,
            duration: data.duration,
            killFeed: data.killFeed || [],
            isGameOver: true,
        });
    } else {
        emitMultiplayerEvent(MULTIPLAYER_EVENTS.ROUND_OVER, {
            winner: game.winner,
            recordId: data.recordId,
            finalStats: data.finalStats || [],
        });
    }
}
