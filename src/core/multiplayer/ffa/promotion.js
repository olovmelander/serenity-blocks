// @ts-check

import { findConnectedComponents } from '../../cascade-helpers.js';
import { restoreBoardState } from '../../game.js';
import { seededRandom } from '../../../utils/helpers.js';
import { normalizeFfaRoundSeed } from '../ffa-round-policy.js';

/**
 * Only for adopted opponent boards. They never run spawnPiece on the peer, so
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
