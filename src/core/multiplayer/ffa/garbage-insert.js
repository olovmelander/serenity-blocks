// Pending garbage going into a board before its next piece, online (versus-rules.js): on the
// host for every player, and on a peer for its own predicted board. Blind entries at the head
// of the queue are taken first (blind.js); the rows go in through the one garbage boundary
// (applyGarbage) by the versus rules, and the host routes any resulting attack.
// Functions take the FFAGameStateP2P.

import { applyGarbage } from '../../game.js';
import { calculateGarbage, versusAttackRules } from '../../garbage.js';
import { isHotPotatoConfig, potatoRoute } from '../hot-potato.js';
import { clearBlind, takeSpawnBlinds } from '../../blind.js';
import { emitMultiplayerEvent, MULTIPLAYER_EVENTS } from '../../../events/multiplayer-events.js';
import { VERSUS_GARBAGE_OPTIONS } from '../versus-rules.js';
import { finishCrossedClear, rememberCounteredRows, rememberSpawnRow } from './late-garbage.js';
import { cancelIncomingLines, drainAllLineBursts, garbageBurstKey } from './garbage-helpers.js';

/**
* Insert pending garbage for a player (after piece spawns)
* HOST ONLY
*/
export function insertPendingGarbage(game, steamId) {
    if (!game.isHost) return;

    const player = game.players.get(steamId);
    if (!player || !player.isAlive) return;

    const { garbageQueue } = player;

    // Blind attacks at the head of the queue (blind.js), exactly as the peer takes them on
    // its own board: a full blind hides the board now, a blind piece hides the piece
    // spawning now once it lands. Rows behind them still go in below.
    takeSpawnBlinds(player.gameState, garbageQueue);

    const totalLines = garbageQueue.getTotalLines();

    if (totalLines === 0) return;

    game._logGarbage(`💥 Inserting ${totalLines} garbage lines for ${player.name}`);
    game._logGarbage(`💥 Queue has ${garbageQueue.entries.length} total entries before dequeue`);

    // Take lines from queue — DRAIN-ALL to match local (one dump), else one burst.
    const burst = game._garbageDrainAll
        ? drainAllLineBursts(garbageQueue)
        : garbageQueue.dequeueLineBurst();

    if (!burst || burst.length === 0) return;

    game._logGarbage(`💥 Dequeued ${burst.length} entries from garbage queue`);

    // Log all entries in burst to debug attackerId
    burst.forEach((entry, idx) => {
        const id = entry.attackerId || 'MISSING';
        game._logGarbage(`  Entry ${idx}: type=${entry.type}, attackerId=${id}, color=${entry.color}`);
    });

    // Whose rows these are (logs only). The frag goes to the holder of the player's frag
    // credit, fed as each attack arrives (FFAAttackRouter.sendGarbageToPlayer).
    const attackerId = burst[burst.length - 1].attackerId
        || burst.find((entry) => entry.attackerId)?.attackerId || null;
    const killerId = player.lastAttackerId || null;
    const killerName = killerId ? (game.players.get(killerId)?.name || null) : null;
    const isSelfKill = !killerId || killerId === steamId;

    // Board mutation + grid/cache repair live in the ONE boundary (§5.1). Versus garbage
    // never tops a player out (only a blocked spawn does), and rows its settle completes
    // count as the player's own clear (versus-rules.js).
    const result = applyGarbage(player.gameState, burst, {
        ...VERSUS_GARBAGE_OPTIONS,
        debug: game.debugGarbage,
    });

    if (!result || result.topOut) {
        game._logGarbage(`💀 ${player.name} topped out from garbage insertion!`);
        player.isAlive = false;
        player.gameState.isGameOver = true;
        game._recordNetEvent?.('garbage_inserted', {
            targetSteamId: steamId,
            targetName: player.name,
            lines: burst.length,
            attackerId,
            topOut: true,
        });

        game.fragTracker.recordDeath(steamId, killerId, killerName);
        game._recordNetEvent?.('death', {
            deadSteamId: steamId,
            deadName: player.name,
            killerSteamId: killerId,
            killerName,
            reason: 'garbage_insert',
        });

        emitMultiplayerEvent(MULTIPLAYER_EVENTS.PLAYER_TOPPED_OUT, {
            steamId,
            playerName: player.name,
            killer: killerId,
            killerId,
            killerName,
            isSelfKill,
            isLocal: steamId === game.localPlayerId,
        });
        return;
    }

    // PHASE 3.2: Dispatch garbage insertion event for visual effects
    emitMultiplayerEvent(MULTIPLAYER_EVENTS.GARBAGE_INSERTED, {
        steamId,
        playerName: player.name,
        linesInserted: burst.length,
        isLocal: steamId === game.localPlayerId,
    });
    game._recordNetEvent?.('garbage_inserted', {
        targetSteamId: steamId,
        targetName: player.name,
        lines: burst.length,
        attackerId,
        topOut: false,
    });

    if (result.settleSummary) routeSettleAttack(game, steamId, result.settleSummary);
}

/**
 * The host inserts every burst and can route the resulting clear directly.
 * A settle shares a placement with the original clear. Reporting it as a
 * peer clear would either consume that report or be rejected as its replay.
 * @param {string} steamId
 * @param {Object} summary cascade summary from applyGarbage (settleSummary)
 */
export function routeSettleAttack(game, steamId, summary) {
    if (game.isHost) {
        game._recordNetEvent?.('attack_ready', { attackerSteamId: steamId, cascadeSummary: summary });
        game.attackRouter.routeAttack(steamId, summary);
    } else if (steamId === game.localPlayerId) {
        predictLocalCounter(game, steamId, summary);
    }
}

/**
 * Local clears can spawn the next piece before the host's reply. Spend the same
 * rows first, without routing an attack or announcing a counter on the peer.
 * Keep their identities until the last pre-clear snapshot has gone by.
 */
export function predictLocalCounter(game, steamId, summary) {
    if (game.isHost || steamId !== game.localPlayerId) return;
    const player = game.players.get(steamId);
    if (!player?.isAlive) return;
    const { garbageQueue } = player;
    const cancel = game.matchConfig?.garbageCancellation === 'full';
    const potato = isHotPotatoConfig(game.matchConfig);
    if (!player.crowdStamps && !potato && (!cancel || !garbageQueue.getTotalLines())) return;
    const rules = versusAttackRules(game.matchConfig);
    if (rules.disableAttacks) return;
    const attack = game.attackRouter.applyCrowdCut(player, calculateGarbage(summary, rules));
    const lines = attack.getTotalLines();
    if (!lines) return;
    const remember = (entry) => {
        if (game._garbageIdempotentEnabled) game._peerConsumedBursts?.add(garbageBurstKey(entry));
    };
    if (potato) {
        const state = game.hotPotatoState;
        if (!state?.enabled) return;
        const { route } = potatoRoute(state, steamId);
        if (route === 'count' && state.sent + lines >= state.target) {
            garbageQueue.entries.forEach(remember);
            garbageQueue.clear();
            clearBlind(player.gameState);
        }
        // Only the host advances the potato or awards a new target.
        if (route !== 'holder') return;
    }
    if (cancel) {
        const queued = garbageQueue.entries;
        const removed = cancelIncomingLines(garbageQueue, lines, remember);
        if (!potato && removed && removed === queued.length && removed < lines) {
            rememberCounteredRows(game, player, queued, attack);
        }
    }
}

/**
 * Insert garbage locally for visual prediction (peers only)
 * Host's broadcast will overwrite with authoritative state
 */
// Stable identity for a garbage line across the peer's predicted consume and the
// host's serialized queue. attackId is `r{round}-a{seq}` (always non-empty for routed
// attacks); lineIndex disambiguates lines within one attack. Falls back to attackSeq.
export function insertLocalGarbagePrediction(game, steamId) {
    if (game.isHost) return; // Host uses _spawnNextPieceForPlayer

    const player = game.players.get(steamId);
    if (!player || !player.isAlive) return;

    const { garbageQueue, gameState } = player;
    finishCrossedClear(game, player);
    // Blind attacks at the head of the queue, on our own board exactly as the host takes
    // them on its copy (blind.js takeSpawnBlinds); the host's snapshot no longer lists them
    // once it has too.
    const blinds = takeSpawnBlinds(gameState, garbageQueue);
    if (game._garbageIdempotentEnabled) blinds.forEach((e) => game._peerConsumedBursts?.add(garbageBurstKey(e)));
    const totalLines = garbageQueue.getTotalLines();

    if (totalLines > 0) {
        // Take lines from queue and insert locally — DRAIN-ALL to match local (one
        // dump), else one burst. Both host and peer flip together via the flag.
        const burst = game._garbageDrainAll
            ? drainAllLineBursts(garbageQueue)
            : garbageQueue.dequeueLineBurst();
        if (burst && burst.length > 0) {
            rememberSpawnRow(game, player, burst);
            // Idempotent-adopt: remember these bursts so the next host snapshot (which
            // still lists them until the host consumes them ~½RTT later) does NOT re-add
            // them in _applySnapshotState → no double-insert / meter rebound.
            if (game._garbageIdempotentEnabled && game._peerConsumedBursts) {
                for (const entry of burst) game._peerConsumedBursts.add(garbageBurstKey(entry));
            }
            const normalizedBurst = burst.map((entry) => ({
                ...entry,
                holeMask: typeof entry.holeMask === 'number' ? entry.holeMask : 0,
                variant: entry.variant || 'normal',
            }));

            // Board mutation + grid/cache repair live in the ONE boundary (§5.1), by the
            // same versus rules as the host. The host decides deaths and routes settle attacks.
            // Only the counter against our own queue needs prediction.
            const result = applyGarbage(gameState, normalizedBurst, {
                ...VERSUS_GARBAGE_OPTIONS,
                debug: game.debugGarbage,
            });
            if (steamId === game.localPlayerId && result?.success && !result.topOut && !result.overflowCells
                && !result.settledSteps && result.settleClearedRows?.length === 0) {
                game._peerBoardHistory?.recordLift(gameState.piecesPlaced, burst.length, game.roundGeneration);
            }
            if (result?.settleSummary) routeSettleAttack(game, steamId, result.settleSummary);

            // Dispatch event for UI feedback
            emitMultiplayerEvent(MULTIPLAYER_EVENTS.GARBAGE_INSERTED, {
                steamId,
                playerName: player.name,
                linesInserted: burst.length,
                isLocal: true,
            });
        }
    }

    // Trigger render to show the garbage
    game.renderAllPlayers();
}
