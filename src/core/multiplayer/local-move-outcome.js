// @ts-check

import { canPlacePiece } from '../game.js';

/**
 * Can the local piece move by (dx, dy) now?
 * - 'move': it can.
 * - 'lock': versus soft drop takes a blocked gravity step, locking the piece.
 * - 'blocked': a wall or the stack is in the way, so nothing would change.
 * - 'later': no piece is falling (between pieces, or mid-cascade), so the command waits
 *   for the next one on both sides.
 * @param {Record<string, any>|null|undefined} gameState
 * @param {number} dx
 * @param {number} dy
 * @returns {'move'|'blocked'|'later'|'lock'}
 */
export function localMoveOutcome(gameState, dx, dy) {
    const piece = gameState?.currentPiece;
    if (!piece || gameState.isProcessingPhysics) return 'later';
    if (canPlacePiece(gameState, piece, piece.x + dx, piece.y + dy)) return 'move';
    if (dy === 1 && dx === 0 && gameState.lockStyle === 'gravity' && !gameState.gravityWaits) return 'lock';
    return 'blocked';
}
