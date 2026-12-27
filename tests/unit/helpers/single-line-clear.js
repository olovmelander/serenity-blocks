import { rebuildBoardGridFromPieces } from '../../../src/core/board.js';
import { spawnPiece } from '../../../src/core/game.js';

/** The first I fills the rightmost four cells of the bottom row. */
export function prepareSingleLineClear(state) {
    state.nextPieces = ['I', 'O', 'Z', 'T', 'L', 'S', 'J', 'I', 'O'];
    state.lockedPieces = [{
        type: 'I',
        shape: [Array(6).fill(1)],
        x: 0,
        y: state.boardGrid.length - 1,
        color: '#fff',
        pieceId: 99,
    }];
    rebuildBoardGridFromPieces(state.lockedPieces, state.boardGrid);
    spawnPiece(state);
    Object.assign(state.currentPiece, { shape: [[1, 1, 1, 1]], x: 6 });
}
