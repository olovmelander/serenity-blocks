// @ts-check
import { captureBlindSnapshot, restoreBlindSnapshot } from '../../blind.js';
import { COLS, ROWS, HIDDEN_ROWS } from '../../constants.js';
import { BINARY_MAGIC, BinaryEncoder, BinaryDecoder } from '../../network/binary-encoding.js';
import { decodeBase64, encodeBase64 } from './resync-coordinator.js';

// Eight full wells, including a colour change and a blind timer on every
// cell, fit within this bound along with twenty meter rows per player.
const MAX_ENCODED_LENGTH = 32 * 1024;

/** Capture now, before an election or a delayed result can move the pieces.
 * @param {any} game
 */
export function captureResultBoards(game) {
    try {
        const players = [];
        for (const [steamId, { gameState: state, garbageQueue }] of game.players) {
            const grid = state?.boardGrid;
            if (grid?.length !== ROWS + HIDDEN_ROWS || !grid.every((row) => row?.length === COLS)) return undefined;
            // Only the visible segments travel with the well. Omit attack
            // identifiers, hole masks, timing and other simulation data.
            const garbageEntries = (garbageQueue?.entries || [])
                .filter((entry) => entry.type === 'line')
                .map(({ type, attackerId, color }) => ({ type, attackerId, color }));
            players.push({
                steamId,
                grid,
                currentPiece: state.currentPiece,
                nextPieces: state.nextPieces?.slice(0, 5) || [],
                blind: captureBlindSnapshot(state),
                // A cursor enables the cell grouping section of the normal
                // keyframe, preserving piece boundaries in the large well.
                pieceCursor: state.randomGenerator?.getState?.() ?? 0,
                name: '',
                color: '',
                score: 0,
                lines: 0,
                level: 1,
                frags: 0,
                isAlive: true,
                awaitingSpawn: false,
                garbagePending: garbageEntries.length,
                dropCounter: 0,
                dropInterval: 0,
                garbageEntries,
                lockedPieces: [],
            });
        }
        const encoder = new BinaryEncoder();
        encoder.debugMode = false; // The optional result field is always a binary keyframe.
        const packed = encoder.encodeSnapshot({
            players, gamePhase: 'finished', winner: null, timestamp: 0, tick: 0, simTick: 0, snapshotSeq: 0,
        });
        const encoded = encodeBase64(new Uint8Array(packed));
        return encoded.length <= MAX_ENCODED_LENGTH ? encoded : undefined;
    } catch (error) {
        console.warn('[Online] Unable to include final boards', error);
        return undefined;
    }
}

/** Read a presentation frame only. Results never restart simulation or overwrite
 * a player's input, randomizer, garbage queue or recovery state.
 * @param {any} game
 * @param {any[]} stats
 */
export function resultBoardFrame(game, stats) {
    const encoded = game?.lastMatchResults?.boards;
    if (typeof encoded !== 'string' || !encoded.length || encoded.length > MAX_ENCODED_LENGTH) return null;
    try {
        const bytes = decodeBase64(encoded);
        if (new DataView(bytes.buffer).getUint32(0) !== BINARY_MAGIC) return null;
        const decoder = new BinaryDecoder();
        decoder.debugMode = false;
        const frame = decoder.decodeSnapshot(bytes.buffer);
        if (frame?.gamePhase !== 'finished' || frame.players.length !== stats.length) return null;
        const standings = new Map(stats.map((s) => [s.steamId, s]));
        const players = [];
        for (const p of frame.players) {
            const standing = standings.get(p.steamId);
            if (!standing) return null;
            standings.delete(p.steamId);
            const {
                grid, currentPiece, nextPieces, lockedPieces, blind,
            } = p;
            const gameState = {
                ...standing, boardGrid: grid, currentPiece, nextPieces, lockedPieces, blind,
            };
            restoreBlindSnapshot(gameState, blind);
            players.push({
                ...standing,
                gameState,
                garbageQueue: { getTotalLines: () => p.garbagePending, entries: p.garbageEntries },
                isDisconnected: game.players.get(p.steamId)?.isDisconnected,
            });
        }
        return { players, isResult: true };
    } catch (error) {
        console.warn('[Online] Ignoring invalid final boards', error);
        return null;
    }
}
