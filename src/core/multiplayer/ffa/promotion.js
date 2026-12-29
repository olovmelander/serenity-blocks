// @ts-check

import { findConnectedComponents } from '../../cascade-helpers.js';
import { restoreBoardState } from '../../game.js';
import { seededRandom } from '../../../utils/helpers.js';
import { ensureAttackCredit } from '../versus-rules.js';
import { normalizeFfaRoundSeed } from '../ffa-round-policy.js';

/**
 * For adopted opponents and a knocked-out local player. Neither predicts a spawn, so
 * keep the cursor beside the preview as boards arrive. This also handles a late
 * join and a second election without replaying the whole match.
 * @param {any} player
 * @param {PlayerSnapshot} snapshot
 * @param {number} roundSeed
 */
export function adoptOpponentStream(player, snapshot, roundSeed) {
    const { pieceCursor } = snapshot;
    if (!Number.isInteger(pieceCursor) || pieceCursor < 0 || pieceCursor >= 233280) return;
    const seed = normalizeFfaRoundSeed(roundSeed);
    if (seed === null) return;
    const board = player.gameState;
    if (board.randomGenerator?.seed !== seed || !board.randomGenerator?.setState) {
        board.randomGenerator = seededRandom(seed);
    }
    board.randomGenerator.setState(pieceCursor);
    board.piecesPlaced = snapshot.piecesPlaced;
    if (snapshot.linesUntilNextLevel) board.linesUntilNextLevel = snapshot.linesUntilNextLevel;
    player.crowdStamps = snapshot.crowdStamps;
}

/**
 * Turn display fragments back into the same bodies that fall during a clear.
 * The peer's own simulation and a canonical download already have real pieces.
 * @param {any} board
 */
export function promoteOpponentBoard(board) {
    if (!board?.randomGenerator?.getState) return;
    // Versus always awards the legacy maximum, but only to a spawned piece.
    if (board.currentPiece && board.lockBonusPolicy === 'legacy-max') board.pieceSpawnTime = board.simTimeMs;
    if (!board.lockedPieces?.length || !board.lockedPieces.every(
        (piece) => typeof piece.pieceId === 'string' && piece.pieceId.startsWith('grid-'),
    )) return;
    restoreBoardState(board, {
        lockedPieces: findConnectedComponents(board.boardGrid),
    }, { adoptBoard: true });
}

/**
 * Leave credit untouched during prediction. Only a host ages it on lock and
 * the holder can survive a spent weight in a non-respawning match.
 * @param {any} player
 * @param {number} generation
 */
export function promoteSeat(player, generation) {
    if (player._seatGeneration !== generation || player._seatLife !== player._respawnSeq) return;
    const seat = player._seatContinuation;
    const credit = ensureAttackCredit(player);
    credit.reset();
    credit.holder = seat?.holder ?? null;
    player.lastAttackerId = credit.holder;
    for (const [id, weight] of seat?.weights ?? []) credit.weights.set(id, weight);
    player._clearSeq = seat?.clearSeq || 0;
    player._lockSeq = seat?.lockSeq || 0;
}
