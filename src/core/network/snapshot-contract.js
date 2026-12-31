// @ts-check

/**
 * Deep-copy a 2-D shape/row grid one level down (rows sliced, primitive cells by
 * value). Used for piece `shape` matrices.
 * @param {any} rows
 * @returns {any}
 */
function copyRows(rows) {
    if (!Array.isArray(rows)) return rows;
    const out = new Array(rows.length);
    for (let i = 0; i < rows.length; i++) {
        out[i] = Array.isArray(rows[i]) ? rows[i].slice() : rows[i];
    }
    return out;
}

/**
 * Deep-copy a board grid down to the cell-object level. Cells are mutable
 * `{ type, shapeKey, color }` objects and consumers both replace row entries
 * (`rebuildBoardGridFromPieces`) and can write cell fields in place, so the copy
 * must clone rows AND cells — a shallow row-copy would leave cell objects aliased.
 * @param {any} grid
 * @returns {any}
 */
function copyGridDeep(grid) {
    if (!Array.isArray(grid)) return grid;
    const rows = new Array(grid.length);
    for (let y = 0; y < grid.length; y++) {
        const row = grid[y];
        if (!Array.isArray(row)) { rows[y] = row; continue; }
        const out = new Array(row.length);
        for (let x = 0; x < row.length; x++) {
            const cell = row[x];
            out[x] = cell && typeof cell === 'object' ? { ...cell } : cell;
        }
        rows[y] = out;
    }
    return rows;
}

/**
 * Deep-copy a tetromino record, isolating its `shape` matrix.
 * @param {any} piece
 * @returns {any}
 */
function copyPiece(piece) {
    if (!piece || typeof piece !== 'object') return piece;
    return { ...piece, shape: copyRows(piece.shape) };
}

/** @param {BlindSnapshot} blind @returns {BlindSnapshot} */
function copyBlind(blind) {
    return {
        ...blind,
        cells: (blind.cells || []).map(([index, ticks]) => [index, ticks]),
    };
}

/**
 * An in-progress clear carries a second board for a potential host migration.
 * The wire schema fixes the depth of every mutable field on this turn.
 * @param {InterruptedClear} turn
 * @returns {InterruptedClear}
 */
function copyInterruptedClear(turn) {
    return {
        ...turn,
        grid: copyGridDeep(turn.grid),
        blind: turn.blind && copyBlind(turn.blind),
        footprint: turn.footprint.slice(),
        actions: turn.actions.map((action) => ({ ...action })),
    };
}

/** @param {PackedPlayerSnapshotV7['garbageEntries']} entries */
function copyGarbageEntries(entries) {
    if (!Array.isArray(entries)) return entries;
    // Each consumer needs a mutable queue. Only a populated one has nested data.
    return entries.length ? structuredClone(entries) : [];
}

/**
 * Turn the packed binary-v7 body into the explicit shape accepted by the live
 * snapshot consumer.
 *
 * Steam networking retains each raw keyframe to reconstruct later deltas. The
 * live consumer adopts some nested arrays BY REFERENCE and then mutates them —
 * so the returned object must not alias the retained baseline on any mutable
 * nested field, or the next delta reconstruction is poisoned (a silent desync).
 * This is why the copy is load-bearing and fully deep.
 *
 * P0-8 (review §2.9): the previous `structuredClone(snapshot)` cloned the WHOLE
 * world (incl. the immutable top-level) through the slow structured-clone path on
 * every receive (~1 MB/s churn on peers → GC tail). This does the SAME deep
 * isolation with a targeted hand-rolled copy: only the per-player mutable
 * containers are cloned (grid to the cell level, `lockedPieces`/`currentPiece`
 * to the shape level, `nextPieces`, `blind`), the immutable top-level
 * fields are shared by reference. Keep structuredClone for populated garbage
 * queues, pending reports and Hot Potato metadata.
 *
 * @param {BinaryStateSnapshotV7} snapshot
 * @param {SnapshotHydrationMetadata} [metadata]
 * @returns {StateSnapshot}
 */
export function hydrateBinarySnapshot(snapshot, metadata = {}) {
    return hydrate(snapshot, metadata);
}

/**
 * Consume an unretained result of decodeDeltaSnapshot exactly once. A changed
 * grid and its reconstructed pieces are wholly new, down to each shape.
 * The decoder also creates a new preview list, garbage queue or interrupted
 * turn in full when present in the delta. Check ownership independently of
 * the grid. A retained keyframe stays private, as do the shared rotation
 * tables used for active shapes.
 * @param {BinaryStateSnapshotV7} delta
 * @param {BinaryStateSnapshotV7} keyframe The exact baseline passed to the decoder.
 * @param {SnapshotHydrationMetadata} [metadata]
 * @returns {StateSnapshot}
 */
export function consumeBinaryDelta(delta, keyframe, metadata = {}) {
    return hydrate(delta, metadata, keyframe);
}

/**
 * @param {BinaryStateSnapshotV7} snapshot
 * @param {SnapshotHydrationMetadata} metadata
 * @param {BinaryStateSnapshotV7} [keyframe]
 * @returns {StateSnapshot}
 */
function hydrate(snapshot, metadata, keyframe) {
    const acknowledgements = metadata.acknowledgements || {};
    const potato = metadata.hotPotatoState === undefined ? snapshot.hotPotatoState : metadata.hotPotatoState;

    return {
        ...snapshot,
        players: snapshot.players.map((player, index) => {
            const previous = keyframe?.players[index];
            const fresh = previous && previous.grid !== player.grid && previous.lockedPieces !== player.lockedPieces;
            const freshPreview = previous && previous.nextPieces !== player.nextPieces;
            const freshQueue = previous && previous.garbageEntries !== player.garbageEntries;
            const turn = player.interruptedClear;
            const freshTurn = previous && previous.interruptedClear !== turn;
            return {
                ...player,
                grid: fresh ? player.grid : copyGridDeep(player.grid),
                currentPiece: copyPiece(player.currentPiece),
                nextPieces: !freshPreview && Array.isArray(player.nextPieces)
                    ? player.nextPieces.slice()
                    : player.nextPieces,
                garbageEntries: freshQueue ? player.garbageEntries : copyGarbageEntries(player.garbageEntries),
                lockedPieces: !fresh && Array.isArray(player.lockedPieces)
                    ? player.lockedPieces.map(copyPiece)
                    : player.lockedPieces,
                blind: player.blind && copyBlind(player.blind),
                lastInputSeq: acknowledgements[player.steamId],
                interruptedClear: turn && !freshTurn ? copyInterruptedClear(turn) : turn,
                seat: player.seat && {
                    ...player.seat,
                    pending: player.seat.pending && structuredClone(player.seat.pending),
                    weights: player.seat.weights.map(([id, weight]) => /** @type {[string, number]} */ ([id, weight])),
                },
                lastAttackerId: player.seat?.holder,
                lockSeq: player.seat?.lockSeq,
            };
        }),
        roundGeneration: metadata.roundGeneration,
        migrationEpoch: metadata.migrationEpoch,
        digest: metadata.digest,
        hotPotatoState: potato && structuredClone(potato),
    };
}
