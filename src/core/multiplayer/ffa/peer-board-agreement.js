// @ts-check

import { predatesRespawn } from './respawn.js';
import { clearLateComparison, observeConsumedBurst, tryPeerBoardRepair } from './late-garbage.js';

/**
 * The peer-owns-board backstop. A peer simulates its own board; the host keeps a copy
 * of it a little behind. The two can only be compared at the same point in the piece
 * sequence, so the peer remembers score, lines and settled cells for each recent piece and
 * checks the host's copy against its record for the piece that copy is playing.
 *
 * Comparing whenever the host had applied every input instead read a gravity lock the
 * host had yet to make as a divergence: one lock's points apart, even on a clean link.
 * Each of those froze the player's input for an exact resync.
 */

/** Pieces of the queue, after the falling one, that name a point in the sequence. */
const QUEUE_DEPTH = 4;
/** Recent pieces remembered; the host's copy is never this far behind. */
const HISTORY_LIMIT = 24;
/** Differing comparisons in a row before a resync is asked for. */
export const PEER_DIVERGENCE_RUN = 3;
/** Minimum interval between admitted resync requests. */
export const PEER_RESYNC_COOLDOWN_MS = 3000;

/**
 * Where in the piece sequence a board stands: its falling piece and the queue after it.
 * @param {Record<string, any>|null|undefined} board
 * @returns {string|null} null without a falling piece (between pieces, or mid-cascade)
 */
export function pieceSequenceKey(board) {
    const piece = board?.currentPiece;
    const type = piece?.type ?? piece?.shapeKey;
    const queue = board?.nextPieces;
    if (!type || !Array.isArray(queue) || queue.length < QUEUE_DEPTH) return null;
    let key = `${type}|`;
    for (let i = 0; i < QUEUE_DEPTH; i++) key += `${queue[i] ?? ''}`;
    return key;
}

/**
 * Ten occupied/empty bits per row of the versus board. Capture values, since
 * the live grid is reused and packed snapshots omit local piece identities.
 * Verify every cell even on an unchanged placement. A garbage insertion
 * can modify the grid in place between snapshots of the same piece.
 * @param {unknown} grid
 * @param {string|null} [previous]
 */
function occupiedRows(grid, previous = null) {
    if (!Array.isArray(grid)) return null;
    let prefix = previous?.length === grid.length ? previous : null;
    let rows = '';
    for (let y = 0; y < grid.length; y++) {
        const row = grid[y];
        if (!Array.isArray(row)) return null;
        let mask = 0;
        for (let x = 0; x < row.length; x++) {
            if (row[x]) mask |= 1 << x;
        }
        if (prefix !== null) {
            if (prefix.charCodeAt(y) === mask) continue;
            rows = prefix.slice(0, y);
            prefix = null;
        }
        rows += String.fromCharCode(mask);
    }
    return prefix ?? rows;
}

/**
 * A run of identical pieces can repeat the entire preview on successive
 * turns. Include the placement counter when the snapshot carries one.
 * @param {string} preview
 * @param {unknown} placement
 */
function historyKey(preview, placement) {
    return Number.isSafeInteger(placement) ? `${placement}:${preview}` : preview;
}

/** @typedef {{preview: string, score: unknown, lines: unknown, rows: string|null, pieceTicks?: number}} PieceRecord */

/**
 * A burst may reach the peer one lock after the host. A delayed host sample
 * then shows the previous well lifted by those rows. Require that exact shift,
 * the same garbage (including colours) and just one new tetromino on top.
 * @param {string} before
 * @param {string} after
 * @param {number} count
 * @param {Record<string, any>} view
 * @param {Record<string, any>} own
 */
function matchesLift(before, after, count, view, own) {
    const grid = own.boardGrid;
    const base = before.length - count;
    if (base < 0 || before.length !== after.length || grid?.length !== before.length
        || !before.startsWith('\0'.repeat(count)) || !after.startsWith(before.slice(count))
        || own.lines !== view.lines || own.isProcessingPhysics || own.isGameOver
        || own.currentPiece?.type !== view.nextPieces[0] || view.garbageEntries?.length !== 0
        || !view.isAlive || view.awaitingSpawn || view.interruptedClear) return false;
    let added = 0;
    for (let y = 0; y < grid.length; y++) {
        if (grid[y]?.length !== view.grid[y].length) return false;
        for (let x = 0; x < grid[y].length; x++) {
            const local = grid[y][x];
            const host = view.grid[y][x];
            if (!local && !host) continue;
            if (!host) {
                if (y >= base || local.type !== view.currentPiece.type) return false;
                added++;
            } else if (!local || local.type !== host.type || (y >= base && local.color !== host.color)) return false;
        }
    }
    return added === 4;
}

export class PeerBoardHistory {
    constructor(limit = HISTORY_LIMIT) {
        this.limit = limit;
        /** @type {number|null} the round the records belong to */
        this.roundGeneration = null;
        /** @type {Map<string, PieceRecord>} */
        this.byPiece = new Map();
        /** @type {string|null} */
        this.newestKey = null;
        /** @type {{placement: number, count: number}|null} */
        this.lastLift = null;
    }

    /**
     * Called only for a clean lift, before spawning increments the placement.
     * @param {number} placement
     * @param {number} count
     * @param {number} roundGeneration
     */
    recordLift(placement, count, roundGeneration) {
        if (roundGeneration === this.roundGeneration) this.lastLift = { placement, count };
    }

    /**
     * Remember this peer's own score and lines for the piece it is playing.
     * @param {Record<string, any>|null|undefined} gameState
     * @param {number} [roundGeneration] a new round's sequence starts over: forget the last
     */
    record(gameState, roundGeneration = 0) {
        if (roundGeneration !== this.roundGeneration) {
            this.clear();
            this.roundGeneration = roundGeneration;
        }
        if (!gameState || gameState.isProcessingPhysics === true) return;
        const preview = pieceSequenceKey(gameState);
        if (!preview) return;
        const key = historyKey(preview, gameState.piecesPlaced);
        const previous = this.byPiece.get(key);
        const rows = occupiedRows(gameState.boardGrid, previous?.rows);
        const { score, lines } = gameState;
        const pieceTicks = gameState.blind?.pieceTicks;
        // Only the newest entry can skip the recency update. Revisiting
        // an older placement must still move it to the back of the map.
        if (previous && this.newestKey === key && rows === previous.rows
            && score === previous.score && lines === previous.lines && pieceTicks === previous.pieceTicks) return;
        if (previous) this.byPiece.delete(key);
        this.byPiece.set(key, {
            preview, score, lines, rows, pieceTicks,
        });
        this.newestKey = key;
        if (this.byPiece.size > this.limit) this.byPiece.delete(this.byPiece.keys().next().value);
    }

    /**
     * A reliable attack can arrive during an entire turn missed by the
     * snapshot stream. Keep this sample outside the divergence counter.
     * @param {Record<string, any>} board
     * @returns {(PieceRecord & {placement: number})|null}
     */
    sampleMissingPlacement(board) {
        const preview = pieceSequenceKey(board);
        if (!preview || board.isProcessingPhysics || this.byPiece.has(historyKey(preview, board.piecesPlaced))) {
            return null;
        }
        const rows = occupiedRows(board.boardGrid);
        if (rows === null) return null;
        return {
            preview,
            rows,
            placement: board.piecesPlaced,
            score: board.score,
            lines: board.lines,
            pieceTicks: board.blind?.pieceTicks,
        };
    }

    /**
     * The host's copy of this player against our record of the same piece.
     * @param {Record<string, any>|null|undefined} hostView
     * @param {Record<string, any>} [own]
     * @param {PieceRecord & {placement: number}} [sample] Used only to verify a detached pre-drop reconstruction.
     * @returns {'agree'|'differ'|null} null when we have no record of that piece
     */
    compare(hostView, own, sample) {
        const preview = pieceSequenceKey(hostView);
        if (!preview || !hostView) return null;
        let mine;
        if (Number.isSafeInteger(hostView.piecesPlaced)) {
            mine = this.byPiece.get(historyKey(preview, hostView.piecesPlaced)) ?? this.byPiece.get(preview);
        } else {
            // Only compare an unnumbered snapshot if its preview is unique.
            for (const record of this.byPiece.values()) {
                if (record.preview === preview) {
                    if (mine) return null;
                    mine = record;
                }
            }
        }
        if (!mine && sample?.preview === preview && sample.placement === hostView.piecesPlaced) mine = sample;
        if (!mine) return null;
        if (mine.score !== hostView.score || mine.lines !== hostView.lines) return 'differ';
        // The blind assigned at spawn stays constant for this piece. Cell
        // countdowns and falling-piece positions legitimately vary with latency.
        const ticks = hostView.blind?.pieceTicks;
        if (ticks != null && mine.pieceTicks != null && ticks !== mine.pieceTicks) return 'differ';
        const rows = occupiedRows(hostView.grid, mine.rows);
        if (rows !== null && mine.rows !== null && rows !== mine.rows) {
            const lift = this.lastLift;
            if (lift && lift.placement === hostView.piecesPlaced && own && own.piecesPlaced === lift.placement + 1
                && matchesLift(mine.rows, rows, lift.count, hostView, own)) return 'agree';
            return 'differ';
        }
        return 'agree';
    }

    clear() {
        this.byPiece.clear();
        this.newestKey = null;
        this.lastLift = null;
    }
}

/**
 * Run the backstop on one host snapshot: record our own piece, compare the host's copy,
 * and after PEER_DIVERGENCE_RUN differing comparisons in a row (no agreeing one between)
 * ask the host for one clean exact resync, at most once per PEER_RESYNC_COOLDOWN_MS.
 * @param {Record<string, any>} game the peer's game state
 * @param {{players?: Array<Record<string, any>>, roundGeneration?: number, attackSeq?: number}} state
 * @param {number} now
 * @returns {'agree'|'differ'|null}
 */
export function checkPeerBoardAgreement(game, state, now) {
    const generation = Number(game.roundGeneration) || 0;
    if (game._pendingRoundStart || (typeof state?.roundGeneration === 'number'
        && state.roundGeneration !== generation)) return null;
    if (!(game._peerBoardHistory instanceof PeerBoardHistory)) {
        game._peerBoardHistory = new PeerBoardHistory();
    }
    const history = game._peerBoardHistory;
    const player = game.players?.get?.(game.localPlayerId);
    if (predatesRespawn(player, state)) return null;
    // Eliminated boards can still receive snapshots. Their final differences
    // must not spend the new life's recovery budget.
    if (player?.isAlive === false || player?.awaitingSpawn === true) {
        if (game._desyncCount) clearLateComparison(player);
        game._desyncCount = 0;
        return null;
    }
    const own = player?.gameState;
    if (history.roundGeneration !== generation) game._desyncCount = 0;
    history.record(own, generation);
    const hostView = state?.players?.find?.((candidate) => candidate.steamId === game.localPlayerId);
    if (hostView && own
        && (hostView.piecesPlaced === own.piecesPlaced + 1 || hostView.piecesPlaced + 1 === own.piecesPlaced)) {
        observeConsumedBurst(game, state, player, hostView);
    }
    // A blocked spawn stops prediction. Once a live host has reached or
    // passed that spawn and applied our inputs, the peer needs a fresh
    // board even if the old score, rows and preview all still match.
    const falseTopOut = own?.isGameOver && player?.isAlive && hostView?.isAlive
        && !hostView.awaitingSpawn && hostView.currentPiece && !hostView.interruptedClear
        && hostView.piecesPlaced >= own.piecesPlaced && hostView.lastInputSeq >= (game.inputSequence || 0);
    let verdict = falseTopOut ? 'differ' : history.compare(hostView, own);
    const missedSpawn = hostView?.interruptedClear && !hostView.currentPiece
        && hostView.piecesPlaced + 1 === own?.piecesPlaced && hostView.garbageEntries?.length;
    // The entire previous piece may have passed between snapshots. A
    // notice can prove a queued lift in replay, never a divergence.
    const queued = player?.garbageQueue?.entries;
    const missedLift = verdict === null && hostView && hostView.piecesPlaced + 1 === own?.piecesPlaced
        && queued?.length === 1 && queued[0] && queued[0].attackSeq + 1 === state.attackSeq
        && hostView.garbageEntries?.length === 0;
    if ((verdict === 'differ' || missedSpawn || missedLift) && tryPeerBoardRepair(game, state, hostView)) {
        history.record(own, generation);
        verdict = history.compare(hostView);
    }
    if (verdict === 'agree') {
        if (game._desyncCount) clearLateComparison(player);
        game._desyncCount = 0;
    }
    if (verdict !== 'differ') return verdict;

    game._desyncCount = (game._desyncCount || 0) + 1;
    if (game._desyncCount < PEER_DIVERGENCE_RUN) return verdict;
    if (game._lastResyncAt != null && now - game._lastResyncAt <= PEER_RESYNC_COOLDOWN_MS) return verdict;
    clearLateComparison(player);
    game._desyncCount = 0;
    // A barrier or transport cooldown can reject this request. Keep the
    // history and require three fresh differences before trying again.
    if (game._requestResync?.() !== true) return verdict;
    game._lastResyncAt = now;
    history.clear();
    console.warn('⚠️ [peerLocalSim] divergence at the same piece '
        + `(score ${own?.score}/${hostView?.score}, lines ${own?.lines}/${hostView?.lines}) → resync`);
    return verdict;
}
