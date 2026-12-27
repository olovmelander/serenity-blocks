import { piecePool } from '../utils/object-pool.js';
import { invalidateGhostCache } from './board.js';

// Locally spawned pieces are borrowed from the pool. Network poses are
// ordinary objects. Drop either one without recycling another seat's piece.
export function replaceActivePiece(state, next = null) {
    const previous = state.currentPiece;
    if (previous === next) return;
    if (previous && piecePool.active.has(previous)) piecePool.release(previous);
    state.currentPiece = next;
    invalidateGhostCache(state);
}

/** Stop future deals but preserve the pose for results, death effects and terminal checkpoints. */
export function retirePieceOwner(state) {
    if (!state) return;
    state.isStopped = true;
    const piece = state.currentPiece;
    // Pool reset drops its shape reference. The final board keeps that shape,
    // and the next borrower gets a fresh one from the spawn or replay path.
    if (piece && piecePool.active.has(piece)) replaceActivePiece(state, { ...piece });
}
