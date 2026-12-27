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
