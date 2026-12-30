/**
 * Frag Tracker - Kill Counting & Win Conditions
 *
 * Tracks player deaths, awards frags (kills), and checks win conditions
 * Implements all 5 end conditions: frags, time, points, lines, never
 *
 * Survivor: the last player standing takes the round, then everyone restarts.
 * Free-for-all: a knock-out ends nothing (the player comes back, ffa/respawn.js); the
 * match runs until its goal.
 */

import { emitMultiplayerEvent, MULTIPLAYER_EVENTS } from '../../events/multiplayer-events.js';
import { MessageTypes } from '../network/message-types.js';
import { sessionTimeMs } from '../network/session-time.js';
import { applyFinalStandings, roundCarryTotals, scheduleFfaRoundRestart } from './ffa-round-policy.js';
import { confirmResult } from './ffa/result-confirmation.js';
import { captureResultBoards } from './ffa/result-boards.js';
import { elapsedMatchMs } from './ffa/match-clock.js';
import { readVersusGameType } from './versus-rules.js';

/**
 * The wall clock for dated kill records and match timestamps.
 */
export function wallClockNow() {
    return Date.now();
}

/** The stat that decides a match by its end condition (as the scoreboard reads it). */
function decidingStat(endCondition) {
    if (endCondition === 'lines') return 'lines';
    if (endCondition === 'points' || endCondition === 'time') return 'score';
    return 'frags';
}

export class FragTracker {
    constructor(ffaGameState) {
        this.gameState = ffaGameState;

        // Kill feed (recent kills for display)
        this.killFeed = [];
        this.MAX_KILL_FEED = 10;

        // Recent deaths for diagnostics. Match totals live on the roster, so a long
        // free-for-all never grows past the reliable download history budget.
        this.MAX_DEATH_HISTORY = 64;
        this.deathLog = [];
    }

    /** Timestamp for the kill feed. */
    _wallNow() {
        return wallClockNow();
    }

    /**
   * Host authority is read live from the owning game state. A value cached at
   * construction left a peer promoted by host migration unable to record deaths
   * or end a round — the match froze after every migration.
   */
    get isHost() {
        return Boolean(this.gameState?.isHost);
    }

    /**
   * Record a player death and award frag to killer
   * (HOST ONLY)
   */
    recordDeath(deadPlayerSteamId, killerSteamId = null, explicitKillerName = null, { deferEnd = false } = {}) {
        if (!this.isHost) {
            console.warn('⚠️ Only host can record deaths');
            return;
        }

        const deadPlayer = this.gameState.players.get(deadPlayerSteamId);
        if (!deadPlayer) {
            return; // Player doesn't exist
        }

        // Mark player as dead
        deadPlayer.isAlive = false;
        deadPlayer.deaths = (deadPlayer.deaths || 0) + 1;
        deadPlayer._outAt = sessionTimeMs(); // Local respawn deadline, independent of the kill feed timestamp.
        console.log(`💀 ${deadPlayer.name} has died`);
        // Free-for-all: the rows waiting for a knocked-out board go with it; it comes back empty.
        if (this.isFreeForAll()) deadPlayer.garbageQueue?.clear?.();

        // Award frag to killer (if not self-kill)
        if (killerSteamId && killerSteamId !== deadPlayerSteamId) {
            const killer = this.gameState.players.get(killerSteamId);

            if (killer) {
                killer.frags++;
                console.log(`🏆 ${killer.name} scored a frag! (${killer.frags} total)`);

                // Add to kill feed
                this.addToKillFeed({
                    killer: killer.name,
                    killerSteamId: killer.steamId,
                    victim: deadPlayer.name,
                    victimSteamId: deadPlayer.steamId,
                    timestamp: this._wallNow(),
                });

                // Broadcast frag event
                this.gameState.network.broadcastToAll(MessageTypes.GAME_PLAYER_FRAG, {
                    killer: killerSteamId,
                    killerName: killer.name,
                    victim: deadPlayerSteamId,
                    victimName: deadPlayer.name,
                    fragCount: killer.frags,
                });
            }
        } else {
            // Self-kill or no killer
            this.addToKillFeed({
                killer: null,
                killerSteamId: null,
                victim: deadPlayer.name,
                victimSteamId: deadPlayer.steamId,
                timestamp: this._wallNow(),
            });
        }

        // Resolve killer name
        let killerName = explicitKillerName;
        if (!killerName && killerSteamId) {
            const killer = this.gameState.players.get(killerSteamId);
            if (killer) {
                killerName = killer.name;
            } else {
                // Fallback: try looking up by string if ID mismatch
                const killerStr = String(killerSteamId);
                const killerByStr = this.gameState.players.get(killerStr);
                killerName = killerByStr ? killerByStr.name : `Unknown (ID: ${killerSteamId})`;
            }
        }

        // Broadcast death event
        this.gameState.network.broadcastToAll(MessageTypes.GAME_PLAYER_DIED, {
            player: deadPlayerSteamId,
            deaths: deadPlayer.deaths,
            roundGeneration: this.gameState.roundGeneration,
            playerName: deadPlayer.name,
            killer: killerSteamId,
            killerName, // Add explicit killer name
        });

        // Log death
        this.deathLog.push({
            victim: deadPlayerSteamId,
            victimName: deadPlayer.name,
            killer: killerSteamId,
            killerName,
            timestamp: this._wallNow(),
        });

        if (this.deathLog.length > this.MAX_DEATH_HISTORY) this.deathLog.shift();

        // Hosts polling several boards resolve the whole tick before deciding a winner.
        if (!deferEnd) this.checkMatchEnd();
    }

    /**
   * Add kill to kill feed
   */
    addToKillFeed(kill) {
        this.killFeed.unshift(kill);

        // Keep only recent kills
        if (this.killFeed.length > this.MAX_KILL_FEED) {
            this.killFeed.pop();
        }
    }

    /**
   * Check if match should end based on win conditions
   */
    checkMatchEnd() {
        if (!this.isHost || this.gameState.gamePhase === 'finished' || this.gameState._resultConfirmation) return;

        const alivePlayers = Array.from(this.gameState.players.values())
            .filter((p) => p.isAlive);

        // Check win conditions
        const winner = this.checkWinCondition(alivePlayers);

        if (winner) {
            this.endMatch(winner);
        }
    }

    /** Whether the match is a free-for-all: knocked-out players come back (versus-rules.js). */
    isFreeForAll() {
        return readVersusGameType(this.gameState.matchConfig) === 'ffa';
    }

    /**
   * Check win condition based on match config
   * Returns winning player or null
   */
    checkWinCondition(alivePlayers) {
        const config = this.gameState.matchConfig;

        // Free-for-all: knock-outs end nothing, since every player comes back. Only the goal
        // ends the match, or a match left with one player: they win it (ffa/presence.js).
        if (this.isFreeForAll()) {
            const present = Array.from(this.gameState.players.values()).filter((p) => p && !p.isDisconnected);
            if (present.length < 2) return present[0] || { steamId: null, name: 'Draw' };
            return this.checkGoal(config);
        }

        // Last player standing always wins (if only 1 alive)
        if (alivePlayers.length === 1) {
            console.log(`🏆 Last player standing: ${alivePlayers[0].name}`);
            return alivePlayers[0];
        }

        // All players dead = draw/no winner
        if (alivePlayers.length === 0) {
            console.log('💀 All players dead - draw!');
            return { steamId: null, name: 'Draw' }; // Special draw case
        }

        return this.checkGoal(config);
    }

    /**
     * The player who reached the match's goal, or null.
     * @param {{ endCondition?: string, endConditionValue?: number }} config
     */
    checkGoal(config) {
        // Check specific end conditions
        switch (config.endCondition) {
        case 'frags': {
            // First to X frags wins
            const topPlayer = Array.from(this.gameState.players.values())
                .reduce((top, p) => (p.frags > top.frags ? p : top));

            if (topPlayer.frags >= config.endConditionValue) {
                console.log(`🏆 ${topPlayer.name} reached ${topPlayer.frags} frags!`);
                return topPlayer;
            }
            break;
        }

        case 'time': {
            // Highest score after X minutes
            const elapsed = elapsedMatchMs(this.gameState) / 60000;

            if (elapsed >= config.endConditionValue) {
                const topPlayer = Array.from(this.gameState.players.values())
                    .reduce((top, p) => (p.gameState.score > top.gameState.score ? p : top));

                console.log(`⏱️ Time's up! ${topPlayer.name} wins with ${topPlayer.gameState.score} points`);
                return topPlayer;
            }
            break;
        }

        case 'points': {
            // First to X thousand points wins
            const targetScore = config.endConditionValue * 1000;
            const topPlayer = Array.from(this.gameState.players.values())
                .reduce((top, p) => (p.gameState.score > top.gameState.score ? p : top));

            if (topPlayer.gameState.score >= targetScore) {
                console.log(`🏆 ${topPlayer.name} reached ${topPlayer.gameState.score} points!`);
                return topPlayer;
            }
            break;
        }

        case 'lines': {
            // First to clear X lines wins
            const topPlayer = Array.from(this.gameState.players.values())
                .reduce((top, p) => (p.gameState.lines > top.gameState.lines ? p : top));

            if (topPlayer.gameState.lines >= config.endConditionValue) {
                console.log(`🏆 ${topPlayer.name} cleared ${topPlayer.gameState.lines} lines!`);
                return topPlayer;
            }
            break;
        }

        case 'never':
        default:
            // A manual stop or an unknown goal has no automatic winner.
            return null;
        }

        return null; // No winner yet
    }

    /**
   * End the match with a winner
   */
    endMatch(winner) {
        const game = this.gameState;
        if (!this.isHost || game.hostMigration?.pendingResult || game._hostPartition?.publish
            || game._resultConfirmation || game._preparedResult) return;

        // Capture the winning tick even if a timeout election needs to wait
        // for proof before publishing. Later play cannot change the result.
        const duration = elapsedMatchMs(this.gameState);
        const result = {
            winner,
            duration,
            isGameOver: this.isFreeForAll() || this.checkIfGameIsOver(winner),
            finalStats: this.buildFinalStats(duration, winner?.steamId || null),
            boards: captureResultBoards(game),
            killFeed: this.killFeed.slice(),
        };
        this._confirmOutcome(result, roundCarryTotals(game));
    }

    /** The previous host may have committed just before losing its link. */
    inheritPreparedResult() {
        const game = this.gameState;
        const prepared = game._preparedResult;
        game._preparedResult = null;
        if (!this.isHost || !prepared || prepared.roundGeneration !== game.roundGeneration
            || game.gamePhase !== 'playing') return;
        const winner = game.players.get(prepared.winner)
            || { steamId: prepared.winner, name: prepared.winnerName };
        // The original finalStats already contain the carried totals. Never
        // use the successor's later prediction for a disputed finish.
        this._confirmOutcome({ ...prepared, winner }, {}, prepared);
    }

    _confirmOutcome(result, totals, inherited = null) {
        const game = this.gameState;
        const held = inherited || game.hostMigration?.recovery || game._hostPartition;
        // A promoted host can lose its own majority before the original
        // host check completes. Resolve both holds before confirming.
        const settle = () => {
            if (game._hostPartition) {
                game._hostPartition.publish = settle;
                return;
            }
            confirmResult(game, inherited || this._resultPacket(result), (sent) => {
                if (sent || held) this._settleResult(result, totals, sent);
                else this._publishResult(result);
            });
        };
        if (!game.hostMigration?.deferResult(settle)) settle();
    }

    _settleResult(result, totals, sent) {
        const game = this.gameState;
        // A Survivor restart reads the live seats. Undo all scoring since
        // the winning tick, without undoing any actual lobby departures.
        applyFinalStandings(game, result.finalStats);
        game.players.forEach((player, id) => {
            if (player.isDisconnected) player.isAlive = false;
            if (Object.hasOwn(totals, id) && player.gameState) Object.assign(player.gameState, totals[id]);
        });
        this.killFeed = result.killFeed;
        const present = Array.from(game.players.values()).filter((player) => !player.isDisconnected);
        if (!result.isGameOver && present.length === 1) {
            // A departure during the disputed finish is like one between rounds.
            const [winner] = present;
            const finalStats = this.buildFinalStats(result.duration, winner.steamId);
            this._publishResult({
                ...result, winner, finalStats, isGameOver: true,
            });
            return;
        }
        this._publishResult(result, sent);
    }

    _resultPacket({
        winner, duration, isGameOver, finalStats, killFeed, boards,
    }) {
        const { network, matchConfig: config, matchStartTime } = this.gameState;
        const recordId = `${String(network.matchId)}:${String(network.matchNonce || matchStartTime)}`;
        return {
            roundGeneration: this.gameState.roundGeneration,
            winner: winner?.steamId || null,
            winnerName: winner?.name || 'Draw',
            endCondition: config.endCondition,
            endConditionValue: config.endConditionValue,
            finalStats,
            boards,
            recordId,
            duration,
            killFeed,
            isGameOver,
        };
    }

    _publishResult(result, sent = null) {
        const {
            winner, duration, isGameOver, finalStats, killFeed,
        } = result;
        const game = this.gameState;
        game.gamePhase = 'finished';
        game.winner = winner;
        game.stopStateSyncLoop();
        game.stopGameLoop();

        // Retain the exact outcome that peers confirmed for later redelivery.
        const config = game.matchConfig;
        game.lastMatchResults = sent || this._resultPacket(result);
        const { recordId } = game.lastMatchResults;
        if (sent) {
            const commit = {
                roundGeneration: game.roundGeneration, migrationEpoch: game.migrationEpoch || 0, recordId,
            };
            game.network.broadcastToAll(MessageTypes.GAME_RESULT_COMMIT, commit);
            // After quorum, race the tiny release past reliable retransmissions. Only a
            // peer holding this exact result can act on it. The ordered copy always follows
            // the result itself, even if this hint is lost or arrives before the proposal.
            try {
                game.network.broadcastToAll(MessageTypes.GAME_RESULT_COMMIT, commit, {
                    channel: 1, delivery: 'unreliable_no_delay',
                });
            } catch {
                game._recordNetEvent?.('result_commit_hint_failed');
            }
        } else {
            game.network.broadcastToAll(MessageTypes.GAME_MATCH_END, game.lastMatchResults);
        }

        console.log('🎊 MATCH OVER!');
        console.log(`🏆 WINNER: ${winner?.name || 'Draw'}`);
        console.log('📊 Final Standings:');
        finalStats.forEach((stats) => {
            console.log(`  ${stats.placement}. ${stats.name} - ${stats.frags} frags, ${stats.score} points, ${stats.lines} lines`);
        });

        if (isGameOver) {
            // GAME OVER - Winner reached the goal!
            console.log('🎊 GAME OVER - Winner reached the goal!');

            emitMultiplayerEvent(MULTIPLAYER_EVENTS.GAME_OVER, {
                winner,
                winnerName: winner?.name || 'Draw',
                finalStats,
                recordId,
                endCondition: config.endCondition,
                endConditionValue: config.endConditionValue,
                duration,
                killFeed,
                isGameOver: true,
            });
        } else {
            // ROUND OVER - Continue to next round
            console.log('🏁 ROUND OVER - next round after the beat');

            if (this.gameState.isHost && this.gameState.players.size >= 1) {
                // The round's outcome holds for a beat (every client shows it), then the
                // next round starts (ffa-round-policy.js).
                emitMultiplayerEvent(MULTIPLAYER_EVENTS.ROUND_OVER, {
                    winner,
                    finalStats,
                    recordId,
                });

                scheduleFfaRoundRestart(this.gameState);
            }
        }

        // Advertise last, once a round over has scheduled the next round. The beat
        // between rounds stays 'playing' (drop-in and Watch); advertising before the
        // schedule left every later round listed as "Finished" (audit NET-05). A match
        // over shows late arrivals a disabled "Finished" through the results window:
        // they can still Watch, but can't drop into an over match. Flips back to 'open'
        // on return-to-lobby (resetReadyStates → broadcastPlayerList).
        this.gameState._advertiseLobbyState?.();
    }

    /**
   * Build final stats array with deaths/APM
   */
    buildFinalStats(durationMs, winnerId = null) {
        const minutes = Math.max(durationMs / 60000, 0.001);
        const deathCounts = this.getDeathCounts();
        const attackStats = this.gameState.getAttackStats ? this.gameState.getAttackStats() : [];
        const attackStatsById = new Map(attackStats.map((stats) => [stats.steamId, stats]));

        const finalStats = Array.from(this.gameState.players.values()).map((p) => {
            const attack = attackStatsById.get(p.steamId);
            const attacksSent = (attack && attack.totalAttacks) || 0;
            const attackLinesSent = (attack && attack.totalLinesSent) || 0;
            const apm = Math.round(attacksSent / minutes);
            const piecesPlaced = p.gameState.piecesPlaced || 0;
            const bpm = Math.round(piecesPlaced / minutes); // BPM = Blocks(Pieces) Per Minute (matches SP)
            const ppm = Math.round(p.gameState.score / minutes); // PPM = Points Per Minute (matches SP)
            const pps = Number((piecesPlaced / Math.max(durationMs / 1000, 0.001)).toFixed(2));

            return {
                steamId: p.steamId,
                name: p.name,
                color: p.color,
                score: p.gameState.score,
                lines: p.gameState.lines,
                piecesPlaced,
                level: p.gameState.level,
                linesUntilNextLevel: p.gameState.linesUntilNextLevel,
                frags: p.frags,
                deaths: deathCounts.get(p.steamId) || 0,
                apm,
                ppm,
                bpm,
                pps,
                attacksSent,
                attackLinesSent,
                isAlive: p.isAlive,
                awaitingSpawn: p.awaitingSpawn === true,
                placement: 0,
            };
        });

        // Rank by what decides the match (a lines race by lines), then frags, score and
        // lines; the winner first, so the results' winner and first place always agree.
        const first = decidingStat(this.gameState.matchConfig?.endCondition);
        const order = [first, ...['frags', 'score', 'lines'].filter((key) => key !== first)];
        finalStats.sort((a, b) => {
            if (winnerId && (a.steamId === winnerId) !== (b.steamId === winnerId)) {
                return a.steamId === winnerId ? -1 : 1;
            }
            const key = order.find((k) => (b[k] || 0) !== (a[k] || 0));
            return key ? (b[key] || 0) - (a[key] || 0) : 0;
        });

        // Assign placements
        finalStats.forEach((stats, index) => {
            stats.placement = index + 1;
        });

        return finalStats;
    }

    /**
   * Build a map of death counts per player
   */
    getDeathCounts() {
        const counts = new Map();
        this.gameState.players.forEach((player, id) => {
            if (player.deaths) counts.set(id, player.deaths);
        });
        return counts;
    }

    /**
   * Check if game is truly over (winner reached the goal)
   */
    checkIfGameIsOver(winner) {
        const config = this.gameState.matchConfig;

        // A match left with one player is over, whatever its goal: in a duel, leaving
        // loses (ffa/presence.js). It used to restart the round for the one who stayed.
        const present = Array.from(this.gameState.players.values()).filter((p) => p && !p.isDisconnected);
        if (present.length < 2) return true;

        // "Never" end condition means rounds go on forever
        if (config.endCondition === 'never') {
            return false;
        }

        // Last player standing or all dead is just a round win, not game over
        // Game only ends when someone reaches the actual goal
        switch (config.endCondition) {
        case 'frags':
            return winner && winner.frags >= config.endConditionValue;
        case 'points':
            return winner && winner.gameState && winner.gameState.score >= (config.endConditionValue * 1000);
        case 'lines':
            return winner && winner.gameState && winner.gameState.lines >= config.endConditionValue;
        case 'time': {
            const elapsed = elapsedMatchMs(this.gameState) / 60000;
            return elapsed >= config.endConditionValue;
        }
        default:
            return false;
        }
    }

    /**
   * Get current standings (sorted by frags, then score)
   */
    getStandings() {
        const standings = Array.from(this.gameState.players.values()).map((p) => ({
            steamId: p.steamId,
            name: p.name,
            frags: p.frags,
            score: p.gameState.score,
            lines: p.gameState.lines,
            isAlive: p.isAlive,
        }));

        // Sort by frags, then score, then lines
        standings.sort((a, b) => {
            if (b.frags !== a.frags) return b.frags - a.frags;
            if (b.score !== a.score) return b.score - a.score;
            return b.lines - a.lines;
        });

        return standings;
    }

    /**
   * Get kill feed
   */
    getKillFeed() {
        return this.killFeed;
    }

    /**
   * Clear round history. A fresh match also clears the totals on each player.
   */
    reset() {
        this.gameState._resultConfirmation = null;
        this.gameState._preparedResult = null;
        this.killFeed = [];
        this.deathLog = [];
    }
}
