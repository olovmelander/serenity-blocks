import { COLORS, SHAPES } from '../core/constants.js';
import { drawLandingShadowCanvas, drawPieceSolid } from '../rendering/canvas/canvas-drawing-utils.js';
import { garbageMaterialColor } from '../rendering/board-look.js';
import { TetrominoStyleManager } from '../rendering/tetromino-style-manager.js';
import { CanvasBoardEffects } from './effects/canvas-board-effects.js';
import { eventBus, EVENTS } from '../events/event-bus.js';
import { escapeAttribute, sanitizeCssColor } from '../utils/dom-safety.js';
import { applyPlayerColor } from './board-walls.js';
import { fieldSizeClass } from './online-versus-layout.js';
import { createSpectatorPadControls } from './spectator-pad-controls.js';
import { menuCoversGame } from './sheet-input.js';
import {
    createOutCard, createStatusCard, showOutCard, showStatusCard,
} from './keystone/out-card.js';

/**
 * A frag count in words ("1 frag", "3 frags"), never an icon; the number alone on a small
 * station's plate, so the name keeps its room.
 */
const fragLabel = (n, compact = false) => {
    const count = Number(n) || 0;
    if (compact) return String(count);
    return `${count} frag${count === 1 ? '' : 's'}`;
};

/** Stations this small (block px) show the frag count as the number alone. */
const COMPACT_PLATE_BLOCK = 13;

/**
 * Whether a board cell is hidden by a blind attack (core/blind.js): its own `blind` time, or
 * its index (y * 10 + x) among a wire snapshot's hidden cells.
 * @param {any} cell
 * @param {number} index
 * @param {Set<number>|null} hidden
 */
const isHiddenCell = (cell, index, hidden) => Boolean(cell) && (
    Number(cell.blind) > 0 || Boolean(hidden?.has(index))
);

/** @param {{ cells?: Array<[number, number]> }|null|undefined} blind */
const hiddenIndexSet = (blind) => (Array.isArray(blind?.cells) && blind.cells.length > 0
    ? new Set(blind.cells.map((cell) => cell[0]))
    : null);

/**
 * The grid as a watcher sees it: hidden cells are left out (the grid itself when none is).
 * @param {Array<Array<any>>} grid
 * @param {{ cells?: Array<[number, number]> }|null|undefined} blind
 */
function visibleGrid(grid, blind) {
    if (!Array.isArray(grid)) return grid;
    const hidden = hiddenIndexSet(blind);
    const anyHidden = grid.some((row, y) => row?.some?.((cell, x) => isHiddenCell(cell, y * 10 + x, hidden)));
    if (!anyHidden) return grid;
    return grid.map((row, y) => (Array.isArray(row)
        ? row.map((cell, x) => (isHiddenCell(cell, y * 10 + x, hidden) ? null : cell))
        : row));
}

// Mix without building a string for each occupied cell at display refresh rate.
function mixCellValue(hash, value) {
    if (typeof value !== 'string') return Math.imul(hash ^ (value || 0), 16777619);
    let next = Math.imul(hash ^ value.length, 16777619);
    for (let i = 0; i < value.length; i++) next = Math.imul(next ^ value.charCodeAt(i), 16777619);
    return next;
}

/** A cleared wave's rows hold ~130–160 ms (physics LINE_CLEAR_HOLD_MS); the clean canvas lands as they go. */
const CLEAN_CANVAS_LAND_MS = 200;

const DEFAULT_EFFECTS = {
    glowRadius: 0,
    glowIntensity: 0,
    glowColor: 'auto',
    outline: false,
    outlineWidth: 0,
    outlineColor: '#ffffff',
    pulse: false,
    pulseSpeed: 0,
    pulseAmplitude: 0,
};

/**
 * What the other players read on the tile of someone waiting to come in. In a free-for-all
 * that player is one key press from playing (a drop-in, or back after a blip); in Survivor they
 * play from the next round. The tile used to say "Next round" in both.
 * @param {boolean} freeForAll
 */
export function waitingTileWords(freeForAll) {
    return freeForAll
        ? { title: 'Waiting', note: 'Plays at a key press' }
        : { title: 'Next round', note: 'Joined mid-match' };
}

function cancelDeathAnimation(board) {
    if (board.shakeTimer != null) clearTimeout(board.shakeTimer);
    if (board.outCardTimer != null) clearTimeout(board.outCardTimer);
    board.shakeTimer = null;
    board.outCardTimer = null;
    board.deathAnimationActive = false;
}

/**
 * OpponentWatchManager - the opponents' field in online versus: every opponent as a small
 * station (a plate with the name and frags, the next piece, the well with its garbage
 * meter outside the left wall), sized by the stage's layout (online-versus-layout.js,
 * setFieldLayout) and kept in roster order. Canvas-based rendering for performance.
 * A spectator clicks a board to spotlight it.
 */
export class OpponentWatchManager {
    constructor(container) {
        this.container = container;
        this.watchedPlayers = []; // Max 4 player IDs
        this.playerBoards = new Map(); // playerId -> { canvas, ctx, nextCtx, name, element }
        // Phase 1+2: per-opponent CanvasBoardEffects overlay (transient line-clear FLASH +
        // combo). Keyed by the same playerKey as playerBoards. Lives on a separate overlay
        // canvas — never writes the opponent grid, so it cannot fight the snapshot interp.
        this._boardEffects = new Map();
        // Knock-outs announced this round (id -> who did it): a tile stays Out even when a
        // snapshot sent before the death arrives after it, or when the field is rebuilt.
        this._knockedOut = new Map();
        this.allPlayers = [];
        this.localPlayerId = null;
        // Everyone fits the field (eight players: seven opponents, eight for a spectator).
        this.maxVisible = 8;
        // The stage's sizes for the field ({ block, rows, columns }), when it sets them.
        this._fieldLayout = null;
        // Current grid layout (cols×rows), kept in sync with the actual CSS grid so
        // _handleResize sizes each mini-canvas to the REAL cell, not a hardcoded 2x2.
        this._gridCols = 2;
        this._gridRows = 2;
        // Spectator "spotlight": a large main-board canvas that renders ONE selected
        // player (a spectator has no board of their own). Driven by the same animation
        // loop + draw code as the mini-boards. spotlightMode makes a mini-board CLICK
        // pick the spotlight player instead of toggling the watch set.
        this.spotlightCanvas = null;
        this.spotlightCtx = null;
        this.spotlightPlayerId = null;
        this.spotlightMode = false;
        this.onSpotlightChange = null;
        this._spotlightSig = null;
        this._spotlightShownId = null;
        this._spotlightHeaderSig = null; // id|frags|alive — fires onChange so the header stays live
        // {garbageMeter, garbageFill, garbageSegments} for the spotlight's pending-garbage bar.
        this._spotlightGarbage = null;
        this._spotlightGarbageSig = null;
        this._spotlightLayout = null;
        this._spotlightResizeObserver = null;
        this._spotlightVisibilityObserver = null;
        this.autoWatchEnabled = true;
        this._autoAlive = [];
        this.selectionSignature = '';
        this.selectBtn = null;
        this.autoWatchBtn = null;
        this.modeIndicator = null;
        this.popup = null;
        this.boundDocClick = null;
        this.boundPopupClick = null;
        this.boundPopupWheel = null;
        this.styleManager = null;
        this.styleInitPending = false;

        // === PERFORMANCE OPTIMIZATIONS ===
        // Persistent color cache - reused across all renders (saves ~240 Map allocations/sec)
        this._colorCache = new Map();
        this._styleConfigCache = new Map();
        this._lastNextPieces = new Map(); // playerId -> last visible preview slots
        // Smoothness/perf: only repaint a mini-board when its grid/piece/blind actually
        // changed, instead of an unconditional 60–144fps CPU flood-fill per opponent (which
        // competed with the local board + WebGPU theme for main-thread time → micro-stutter).
        // The clear-FLASH overlay self-animates on its OWN canvas, so skipping the grid
        // repaint here never affects it. Toggle OFF: ?opponentDirtyCheck=0.
        this._renderSigs = new Map(); // playerId -> last-rendered signature
        this._opponentDirtyCheck = (() => {
            try {
                const p = new URLSearchParams(window.location.search);
                if (p.get('owmDirtyCheck') === '0') return false;
                if (p.get('opponentDirtyCheck') === '0') return false;
                if (typeof localStorage !== 'undefined') {
                    if (localStorage.getItem('serenity.owmDirtyCheck') === '0') return false;
                    if (localStorage.getItem('serenity.opponentDirtyCheck') === '0') return false;
                }
            } catch (e) { /* default on */ }
            return true;
        })();

        // Issue 3: opponent mini-boards must use the ACTIVE THEME's tetromino palette, the same
        // as every board on screen. Our PERSISTENT _colorCache memoizes pieceType→color and was
        // never invalidated — it shadowed the refresh, so opponent pieces stayed on the previous
        // theme's colors. Clear the color cache (and the render-dirty signatures, so the repaint
        // isn't suppressed) on theme/settings changes so all boards stay in lockstep.
        this._onThemeOrSettingChange = () => {
            this._colorCache.clear();
            this._styleConfigCache.clear();
            this._invalidateBoardPaint();
            this.styleManager?.refresh?.();
        };
        this._themeUnsub = eventBus.on(EVENTS.THEME_CHANGED, this._onThemeOrSettingChange);
        if (typeof window !== 'undefined') {
            window.addEventListener('settingsChanged', this._onThemeOrSettingChange);
        }

        // A restored 2D canvas has lost its pixels. The board may be stationary.
        // Capture on the field so replacing tiles and previews needs no rewiring.
        this._onCanvasRestored = () => this._invalidateBoardPaint();
        this.container?.addEventListener?.('contextrestored', this._onCanvasRestored, { capture: true });
        this.animationFrameId = null;
        this.startAnimationLoop();

        this.setupEventListeners();
    }

    /**
     * Scan the visible rows once for painting and lock feedback. Keep visibility
     * separate from the settled hash so expiring a blind never looks like a lock.
     * Reuse the tile as scratch space even when its grid is mutated in place.
     * @private
     */
    _computeBoardHash(grid, stats, blind) {
        if (!grid) return 0;
        let hash = 0;
        const hidden = hiddenIndexSet(blind);
        let occupied = 0;
        let hiddenSig = '';
        for (let row = 4; row < 24; row++) {
            const gridRow = grid[row];
            if (!gridRow) continue;
            let mask = 0;
            for (let col = 0; col < 10; col++) {
                const cell = gridRow[col];
                if (!cell) continue;
                occupied++;
                if (isHiddenCell(cell, row * 10 + col, hidden)) mask |= 1 << col;
                // Plain XOR cancels a whole O piece. Mix positions in order and
                // include what changes a component's appearance even at rest.
                hash = Math.imul(hash ^ (row * 10 + col), 16777619);
                if (typeof cell === 'object') {
                    hash = mixCellValue(hash, cell.type ?? cell.shapeKey);
                    hash = mixCellValue(hash, cell.color);
                    hash = mixCellValue(hash, cell.id ?? cell.pieceId);
                } else {
                    hash = mixCellValue(hash, cell);
                }
            }
            if (mask) hiddenSig += `${row}:${mask},`;
        }
        if (stats) {
            stats.occupied = occupied;
            stats.hiddenSig = hiddenSig;
            stats.paintHash = hash;
        }
        return hash;
    }

    /**
     * Count occupied cells in the visible playfield (rows 4..23) — same range as
     * _computeBoardHash. Used to classify a board change as a piece LOCK (small positive
     * delta) vs a garbage insert (large positive) vs a line clear (negative).
     * @private
     */
    _countOccupiedCells(grid) {
        if (!grid) return 0;
        let count = 0;
        for (let row = 4; row < 24; row++) {
            const gridRow = grid[row];
            if (!gridRow) continue;
            for (let col = 0; col < 10; col++) {
                if (gridRow[col]) count++;
            }
        }
        return count;
    }

    /**
     * Compute fast hash for piece state (for dirty-checking).
     *
     * P0-7 (review §2.8): quantize position to WHOLE cells, not tenths. The opponent piece is
     * snapshot-INTERPOLATED, so a tenths-precision hash changed almost every frame — defeating
     * the dirty-check in _animate and forcing a full-board connected-component repaint plus a
     * `getBoundingClientRect` forced-layout (in _renderMiniBoard) for every watched opponent,
     * every frame. The mini-board renders at cell granularity, so sub-cell precision was never
     * visible; whole-cell quantization repaints only on an actual cell/rotation change (≈the
     * event-driven snapshot cadence) while staying visually identical on the mini-board.
     * @private
     */
    _computePieceHash(piece) {
        if (!piece) return 'none';
        const type = piece.type
            || piece.shapeKey
            || piece.id
            || (piece.shape ? piece.shape.map((row) => row.join('')).join('/') : 'unknown');
        const x = Number.isFinite(Number(piece.x)) ? Number(piece.x) : 0;
        const y = Number.isFinite(Number(piece.y)) ? Number(piece.y) : 0;
        const rotation = Number.isFinite(Number(piece.rotation)) ? Number(piece.rotation) : 0;
        return `${type}|${Math.round(x)}|${Math.round(y)}|${rotation}`;
    }

    /**
     * Setup event listeners for UI controls
     */
    setupEventListeners() {
        const selectBtn = document.getElementById('select-opponents-btn');
        if (selectBtn) {
            // Remove old listener if any (simplistic approach, mainly for hot reload safety)
            const newBtn = selectBtn.cloneNode(true);
            selectBtn.parentNode.replaceChild(newBtn, selectBtn);
            this.selectBtn = newBtn;

            this.selectBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                const shouldOpen = !this._isPopupVisible();
                this._setPopupVisible(shouldOpen);
            });
        }

        this.autoWatchBtn = document.getElementById('auto-watch-btn');
        this.modeIndicator = document.getElementById('watch-mode-indicator');
        this.popup = document.getElementById('opponent-selection-popup');
        if (this.popup) {
            this.boundPopupClick = (e) => {
                e.stopPropagation();
                const item = e.target.closest('.opponent-selection-item');
                if (!item || !this.popup.contains(item)) return;
                e.preventDefault();
                const pid = item.dataset.playerId;
                this.toggleWatch(pid);
            };
            this.boundPopupWheel = (e) => e.stopPropagation();
            this.popup.addEventListener('click', this.boundPopupClick);
            this.popup.addEventListener('wheel', this.boundPopupWheel, { passive: true });
        }

        this.boundDocClick = (e) => {
            if (!this.popup || this.popup.classList.contains('hidden')) return;
            if (this.popup.contains(e.target)) return;
            if (this.selectBtn && e.target === this.selectBtn) return;
            this._setPopupVisible(false);
        };
        document.addEventListener('click', this.boundDocClick);

        // Add resize listener for perfect aspect ratio sizing
        this.boundResize = this._handleResize.bind(this);
        window.addEventListener('resize', this.boundResize);

        // Use ResizeObserver for more robust layout tracking
        this.resizeObserver = new ResizeObserver(() => this._handleResize());
        if (this.container) {
            // Container may BE the .watch-grid or wrap it
            const grid = this.container.classList.contains('watch-grid')
                ? this.container
                : this.container.querySelector('.watch-grid');
            this.resizeObserver.observe(grid || this.container);
        }

        this._updateAutoWatchUI();
        this._handleResize(); // Initial sizing
    }

    /**
     * The stage's sizes for the field (online-versus-layout.js): each opponent's block and
     * the field's rows and columns. Boards then take exactly 10 × 20 blocks.
     * @param {{ block: number, rows: number, columns: number } | null} layout
     */
    setFieldLayout(layout) {
        const next = layout && layout.block > 0 ? {
            block: Math.round(layout.block),
            rows: Math.max(1, Math.round(layout.rows) || 1),
            columns: Math.max(1, Math.round(layout.columns) || 1),
        } : null;
        const prev = this._fieldLayout;
        if (prev && next && prev.block === next.block && prev.rows === next.rows
            && prev.columns === next.columns) return;
        this._fieldLayout = next;
        this._applyGridLayout(this.watchedPlayers.length);
        this._handleResize();
    }

    /**
     * Calculates available space in the watch grid cells and sets explicit dimensions
     * to guarantee perfect 1:2 board aspect ratio without CSS flexbox bugs.
     * Dynamically measures actual chrome from the DOM for pixel-perfect sizing.
     */
    _handleResize() {
        this._invalidateSpotlightLayout();
        this._invalidateBoardPaint();
        if (!this.container) return;

        // Container may BE the .watch-grid element or may wrap it
        const grid = this.container.classList.contains('watch-grid')
            ? this.container
            : this.container.querySelector('.watch-grid');
        if (!grid) return;

        // The stage sized the field: every board is exactly 10 × 20 of its blocks.
        if (this._fieldLayout) {
            grid.style.setProperty('--mini-canvas-width-px', `${this._fieldLayout.block * 10}px`);
            grid.style.setProperty('--mini-canvas-height-px', `${this._fieldLayout.block * 20}px`);
            return;
        }

        // Calculate available space for a single opponent cell using the ACTUAL grid
        // layout (cols×rows), not a hardcoded 2x2 — otherwise a spectator's wider/taller
        // grid (e.g. 1x2 for two players, 2x4 for eight) sized canvases for the wrong cell,
        // leaving boards cramped with empty space. 4px gap between tracks.
        const cols = this._gridCols || 2;
        const rows = this._gridRows || 2;
        const cellW = (grid.clientWidth - 4 * (cols - 1)) / cols;
        const cellH = (grid.clientHeight - 4 * (rows - 1)) / rows;

        if (cellW <= 0 || cellH <= 0) return;

        // Dynamically measure chrome from the first rendered mini-board
        let verticalChrome = 42; // Conservative fallback
        let horizontalChrome = 12;

        const firstBoard = grid.querySelector('.opponent-mini-board');
        if (firstBoard) {
            const cs = getComputedStyle(firstBoard);
            const padTop = parseFloat(cs.paddingTop) || 0;
            const padBot = parseFloat(cs.paddingBottom) || 0;
            const borderV = (parseFloat(cs.borderTopWidth) || 0) + (parseFloat(cs.borderBottomWidth) || 0);
            const padLeft = parseFloat(cs.paddingLeft) || 0;
            const padRight = parseFloat(cs.paddingRight) || 0;
            const borderH = (parseFloat(cs.borderLeftWidth) || 0) + (parseFloat(cs.borderRightWidth) || 0);

            // Measure each chrome element's actual height
            const nextQueue = firstBoard.querySelector('.opponent-next-queue');
            const nameEl = firstBoard.querySelector('.opponent-name');
            const fragsEl = firstBoard.querySelector('.opponent-frags');

            const nextH = nextQueue ? nextQueue.offsetHeight : 0;
            const nameH = nameEl ? nameEl.offsetHeight + (parseFloat(getComputedStyle(nameEl).marginTop) || 0) : 0;
            const fragsH = fragsEl ? fragsEl.offsetHeight + (parseFloat(getComputedStyle(fragsEl).marginTop) || 0) : 0;

            verticalChrome = padTop + padBot + borderV + nextH + nameH + fragsH;
            horizontalChrome = padLeft + padRight + borderH;
        }

        // Also account for garbage meter width + gap inside grid-frame
        const garbageMeterWidth = 10 + 3; // 10px meter + 3px gap

        // Safety margin: the measured chrome can run a few px short (sub-pixel rounding,
        // flex gaps, the frame border), which let the canvas spill ~6px BELOW its frame →
        // the bottom playfield row got clipped by the frame's overflow:hidden, most visibly
        // with 2 stacked boards that fill the column. Reserve a little headroom so the full
        // board (all 20 rows + floor) always fits inside the frame and the cell.
        const CHROME_SAFETY_PX = 16;
        const maxCanvasHeight = cellH - verticalChrome - CHROME_SAFETY_PX;
        const maxCanvasWidth = cellW - horizontalChrome - garbageMeterWidth;

        // Determine dimensions keeping strictly 1:2 aspect ratio (width:height)
        let canvasW = maxCanvasWidth;
        let canvasH = canvasW * 2;

        // Constrain to available height if needed
        if (canvasH > maxCanvasHeight) {
            canvasH = maxCanvasHeight;
            canvasW = canvasH / 2;
        }

        // Cap opponent board height so multi-opponent layouts don't dwarf the hero/spotlight.
        // COUNT-AWARE (a lone watched board shows near full size): a single opponent
        // (1v1) is allowed to be LARGE; the cap tightens as the roster grows. For 1 opponent
        // the column width is the real bound (≈ left-column width), so this only guards height.
        const visibleCount = this.watchedPlayers.length || 1;
        let maxOpponentCanvasH;
        if (visibleCount <= 1) {
            // 1v1: prominent but clearly SECONDARY to the hero (the left column width alone
            // would make it ~full-height, which read as too big — bound the height too).
            maxOpponentCanvasH = Math.min(760, window.innerHeight * 0.5);
        } else if (visibleCount <= 2) {
            maxOpponentCanvasH = Math.min(620, window.innerHeight * 0.55);
        } else {
            maxOpponentCanvasH = Math.min(440, window.innerHeight * 0.42);
        }
        if (canvasH > maxOpponentCanvasH) {
            canvasH = maxOpponentCanvasH;
            canvasW = canvasH / 2;
        }

        // Apply sensible minimum bound (min 50px width)
        canvasW = Math.max(50, Math.floor(canvasW));
        canvasH = canvasW * 2;

        grid.style.setProperty('--mini-canvas-width-px', `${canvasW}px`);
        grid.style.setProperty('--mini-canvas-height-px', `${canvasH}px`);
    }

    /**
     * Choose a grid shape (cols×rows) that fits the actual number of visible boards into
     * the panel, instead of a fixed 2x2 (which left 2 spectator boards stranded in the top
     * row of an 8-cell grid). Aspect-aware: a tall/narrow panel grows ROWS (max 2 cols), a
     * short/wide panel (responsive row layout) grows COLS. Sets the grid template inline so
     * _handleResize (which reads _gridCols/_gridRows) sizes each canvas to the real cell.
     */
    _applyGridLayout(count) {
        const n = Math.max(1, count | 0);
        const grid = this.container?.classList?.contains('watch-grid')
            ? this.container
            : this.container?.querySelector?.('.watch-grid');

        let cols;
        let rows;
        if (this._fieldLayout) {
            // The stage's field: its columns, and only the rows the boards fill.
            cols = Math.min(this._fieldLayout.columns, n);
            rows = Math.ceil(n / cols);
        } else if (n === 1) {
            cols = 1; rows = 1;
        } else {
            const w = grid ? grid.clientWidth : 0;
            const h = grid ? grid.clientHeight : 1;
            const wide = w > h * 1.2; // short/wide panel (e.g. responsive horizontal layout)
            if (wide) {
                cols = Math.min(n, 4);
                rows = Math.ceil(n / cols);
            } else {
                // Tall/narrow panel: two boards stack (1 col, bigger), 3+ use 2 cols.
                cols = n <= 2 ? 1 : 2;
                rows = Math.ceil(n / cols);
            }
        }

        this._gridCols = cols;
        this._gridRows = rows;

        if (grid) {
            const track = this._fieldLayout ? 'max-content' : 'minmax(0, 1fr)';
            grid.style.gridTemplateColumns = `repeat(${cols}, ${track})`;
            grid.style.gridTemplateRows = `repeat(${rows}, ${track})`;
        }
    }

    _normalizeId(id) {
        if (id === null || id === undefined) return '';
        return String(id);
    }

    _getPlayerId(player) {
        if (!player) return '';
        return this._normalizeId(player.id ?? player.steamId);
    }

    /**
     * Phase 1+2: play a transient staged line-clear FLASH on an OPPONENT's mini-board.
     * `rows` are ABSOLUTE full-board indices (CanvasBoardEffects subtracts HIDDEN_ROWS
     * internally, matching the mini-board's grid draw). No-op for unwatched ids. Never
     * writes the grid — purely an overlay, so it can't fight the snapshot interpolator.
     */
    triggerOpponentClear(playerId, {
        rows = [], lineCount = rows.length, color = '#ffffff', cascadeCount = null, clean = false,
    } = {}) {
        const fx = this._boardEffects.get(this._normalizeId(playerId));
        if (!fx) return;
        fx.triggerLineClearFlash(rows, lineCount, color, cascadeCount);
        fx.triggerLineClearImpact?.(lineCount);
        // The wave that empties the board: the clean canvas lands as its rows go.
        if (clean) fx.triggerPerfectClear?.(0, color, CLEAN_CANVAS_LAND_MS);
    }

    /**
     * Phase 1+2: show a combo badge on an OPPONENT's mini-board (cascade depth >= 2).
     */
    triggerOpponentCombo(playerId, comboCount, color = '#ffd166') {
        const fx = this._boardEffects.get(this._normalizeId(playerId));
        if (!fx) return;
        fx.triggerCombo(comboCount, color);
    }

    triggerOpponentPieceLock(playerId, color = '#6ee7b7') {
        const fx = this._boardEffects.get(this._normalizeId(playerId));
        if (!fx) return;
        fx.triggerPieceLockPulse?.(color);
    }

    _maybeTriggerSettledBoardPulse(playerId, board, state, hash) {
        if (!board || !state?.grid) return;
        const boardHash = hash ?? this._computeBoardHash(state.grid, board);
        const cellCount = board.occupied;
        // First observation for this board: seed the baselines, never pulse on join.
        if (board.settledGridHash === undefined || board.settledGridHash === null) {
            board.settledGridHash = boardHash;
            board.settledCellCount = cellCount;
            return;
        }
        if (boardHash === board.settledGridHash) return;

        const prevCount = Number.isFinite(board.settledCellCount) ? board.settledCellCount : cellCount;
        board.settledGridHash = boardHash;
        board.settledCellCount = cellCount;

        // Only a piece LOCK lands a few new cells (1..4). A garbage insert adds a whole block of
        // rows at once (large positive delta) and already shows its own red garbage flash; a line
        // clear removes cells (delta <= 0) and already shows the clear flash. Skip both so the teal
        // lock-pulse stays a LOCK cue instead of conflating with the dedicated garbage/clear feedback.
        const delta = cellCount - prevCount;
        if (delta < 1 || delta > 4) return;

        const player = this._getPlayerById(playerId);
        const color = state.color || player?.color || '#6ee7b7';
        this.triggerOpponentPieceLock(playerId, color);
    }

    triggerOpponentHardDrop(playerId, dropData = {}, color = '#fbbf24') {
        const fx = this._boardEffects.get(this._normalizeId(playerId));
        if (!fx) return;

        const piece = dropData?.piece || {};
        const shape = piece.shape || [];
        let minX = 0;
        let maxX = 0;
        let maxY = 0;
        let found = false;
        shape.forEach((row, rowIndex) => {
            row.forEach((cell, col) => {
                if (!cell) return;
                minX = found ? Math.min(minX, col) : col;
                maxX = found ? Math.max(maxX, col) : col;
                maxY = found ? Math.max(maxY, rowIndex) : rowIndex;
                found = true;
            });
        });

        const blockSize = fx.blockSize || (fx.width / 10);
        const pieceX = Number.isFinite(Number(piece.x)) ? Number(piece.x) : 4;
        let landingY = 16;
        if (Number.isFinite(Number(dropData?.endY))) {
            landingY = Number(dropData.endY);
        } else if (Number.isFinite(Number(piece.y))) {
            landingY = Number(piece.y);
        }
        const visualMinX = found ? minX : 0;
        const visualMaxX = found ? maxX : 1;
        const centerX = ((pieceX + visualMinX + ((visualMaxX - visualMinX + 1) / 2)) * blockSize);
        const centerY = ((landingY - 4 + 0.5) * blockSize);
        const burstX = Number.isFinite(centerX) ? centerX : fx.width / 2;
        const burstY = Number.isFinite(centerY) ? centerY : fx.height * 0.7;

        fx.spawnBurstParticles?.(
            Math.max(0, Math.min(fx.width, burstX)),
            Math.max(0, Math.min(fx.height, burstY)),
            fx.isFocused ? 15 : 12,
            220,
            color,
        );
        // Light pools along the edge it struck (the shape's bottom row).
        const contactY = (landingY + (found ? maxY : 0) + 1 - 4) * blockSize;
        if (Number.isFinite(contactY)) {
            fx.triggerLanding?.(
                (pieceX + visualMinX) * blockSize,
                Math.max(0, Math.min(fx.height, contactY)),
                (visualMaxX - visualMinX + 1) * blockSize,
                color,
            );
        }
        fx.triggerPieceLockPulse?.(color);
    }

    triggerOpponentGarbage(playerId, color = '#f87171') {
        const fx = this._boardEffects.get(this._normalizeId(playerId));
        if (!fx) return;
        fx.triggerGarbageFlash?.(color);
    }

    triggerOpponentPerfectClear(playerId, depth = 0, color = '#ffffff') {
        const fx = this._boardEffects.get(this._normalizeId(playerId));
        if (!fx) return;
        if (fx.triggerPerfectClear) {
            fx.triggerPerfectClear(depth, color);
            return;
        }
        fx.triggerFlash?.(color, 1.2, 600);
        fx.spawnBurstParticles?.(fx.width / 2, fx.height / 2, fx.isFocused ? 48 : 32, 260, '#9ff7ff');
    }

    setOpponentDeadState(playerId, isDead = true) {
        const fx = this._boardEffects.get(this._normalizeId(playerId));
        if (!fx) return;
        fx.setDeadState?.(isDead);
    }

    /**
     * A knock-out as it is announced (the death message, not the next snapshot: the host
     * stops syncing as a round ends, so a round's last knock-out would never show).
     * Idempotent; a waiting late joiner is never knocked out.
     * @param {string|number} playerId
     * @param {string|null} [killerName]
     */
    knockOutOpponent(playerId, killerName = null) {
        const id = this._normalizeId(playerId);
        if (!id || id === this._normalizeId(this.localPlayerId)) return;
        if (!this._knockedOut) this._knockedOut = new Map();
        if (!this._knockedOut.has(id)) this._knockedOut.set(id, killerName || null);
        const board = this.playerBoards.get(id);
        if (!board || board.isEliminated || board.isWaiting) return;
        board.isEliminated = true;
        this._getBoardHudNodes(board); // a tile no snapshot has reached yet
        this._setBoardClass(board, 'dead', true);
        this.setOpponentDeadState(id, true);
        this._showOpponentDeathAnimation(board, killerName);
    }

    /**
     * Free-for-all: a knocked-out opponent is back in play (multiplayer/ffa/respawn.js). Their
     * knock-out is forgotten and their tile lights up again. Idempotent.
     * @param {string|number} playerId
     */
    reviveOpponent(playerId) {
        const id = this._normalizeId(playerId);
        if (!id) return;
        this._knockedOut?.delete(id);
        const board = this.playerBoards.get(id);
        if (!board) return;
        this._getBoardHudNodes(board); // the respawn can beat the first snapshot
        if (board.isWaiting) {
            board.isWaiting = false;
            this._setBoardClass(board, 'waiting', false);
            this._clearOpponentWaitingOverlay(board);
        }
        board.isEliminated = false;
        this._setBoardClass(board, 'dead', false);
        this._clearOpponentDeathState(board);
    }

    /** Whether the field's stations are small enough to show the frag count as a number. */
    _compactPlates() {
        const block = Number(this._fieldLayout?.block) || 0;
        return block > 0 && block < COMPACT_PLATE_BLOCK;
    }

    /**
     * An opponent's well (the frame around their grid), for the victory crest.
     * @param {string|number} playerId
     * @returns {HTMLElement|null}
     */
    getBoardFrame(playerId) {
        return this.playerBoards.get(this._normalizeId(playerId))?.frame || null;
    }

    /**
     * The match won on an opponent's board: light rises in their colour.
     * @param {string|number} playerId
     * @param {string} [color]
     */
    celebrateOpponent(playerId, color) {
        this._boardEffects.get(this._normalizeId(playerId))?.triggerVictory?.(color);
    }

    clearOpponentEffectStates() {
        this._knockedOut?.clear();
        this.playerBoards.forEach((board, id) => {
            if (board.isEliminated) this.reviveOpponent(id);
        });
        this._boardEffects.forEach((fx) => {
            fx.clearDeaths?.();
            fx.clearAll?.();
        });
    }

    _isPopupVisible() {
        return this.popup && !this.popup.classList.contains('hidden');
    }

    _setPopupVisible(visible) {
        if (!this.popup) return;
        this.popup.classList.toggle('hidden', !visible);
        if (this.selectBtn) {
            this.selectBtn.setAttribute('aria-expanded', visible ? 'true' : 'false');
            this.selectBtn.classList.toggle('is-active', visible);
        }
    }

    _updateAutoWatchUI() {
        if (this.autoWatchBtn) {
            this.autoWatchBtn.setAttribute('aria-pressed', this.autoWatchEnabled ? 'true' : 'false');
            this.autoWatchBtn.classList.toggle('is-active', this.autoWatchEnabled);
        }
        if (this.modeIndicator) {
            this.modeIndicator.textContent = this.autoWatchEnabled ? 'AUTO' : 'MANUAL';
            this.modeIndicator.classList.toggle('is-manual', !this.autoWatchEnabled);
        }
    }

    _getStyleManager() {
        if (this.styleManager) {
            return this.styleManager;
        }
        if (this.styleInitPending) {
            return null;
        }
        const hasWindow = typeof window !== 'undefined';
        const themeManager = hasWindow ? window.themeManager : null;
        const settingsManager = hasWindow ? window.settingsManager : null;
        if (!themeManager || !settingsManager) {
            this.styleInitPending = true;
            setTimeout(() => {
                this.styleInitPending = false;
            }, 100);
            return null;
        }
        // _onThemeOrSettingChange owns the refresh along with invalidating the board caches.
        const manager = new TetrominoStyleManager(themeManager, settingsManager);
        manager.refresh();
        this.styleManager = manager;
        // The cache may hold fallback COLORS[] entries computed before the style manager existed
        // (first paints before themeManager/settingsManager were ready). Drop them so the very
        // first themed paint isn't shadowed by a stale fallback.
        this._colorCache.clear();
        this._styleConfigCache.clear();
        return this.styleManager;
    }

    _getStyleConfig(pieceKey, fallbackColor) {
        const fallback = fallbackColor || COLORS[pieceKey] || '#808080';
        const cacheKey = `${pieceKey || 'unknown'}|${fallback}`;
        if (this._styleConfigCache?.has(cacheKey)) {
            return this._styleConfigCache.get(cacheKey);
        }
        const manager = this._getStyleManager();
        const styleConfig = manager
            ? manager.getStyleForPiece(pieceKey)
            : {
                color: fallback,
                renderMode: 'solid',
                effects: { ...DEFAULT_EFFECTS },
                rendererOverrides: {},
            };
        this._styleConfigCache?.set(cacheKey, styleConfig);
        return styleConfig;
    }

    _getThemedColor(pieceType, fallbackColor, cache) {
        if (!pieceType) return fallbackColor || '#808080';
        if (cache && cache.has(pieceType)) {
            return cache.get(pieceType);
        }
        const manager = this._getStyleManager();
        const color = manager ? manager.getStyleForPiece(pieceType).color : fallbackColor;
        const resolved = color || fallbackColor || '#808080';
        if (cache) {
            cache.set(pieceType, resolved);
        }
        return resolved;
    }

    _getPieceFallbackColor(piece, pieceType) {
        let fallbackColor = piece?.color;
        if (typeof fallbackColor === 'string' && COLORS[fallbackColor]) {
            fallbackColor = COLORS[fallbackColor];
        }
        return fallbackColor || COLORS[pieceType] || '#808080';
    }

    _buildPieceStyleConfig(pieceType, fallbackColor, colorCache) {
        const pieceColor = this._getThemedColor(pieceType, fallbackColor, colorCache);
        const baseStyle = this._getStyleConfig(pieceType, pieceColor);
        const styleConfig = {
            ...baseStyle,
            color: pieceColor || baseStyle?.color || fallbackColor || '#808080',
            effects: { ...(baseStyle?.effects || DEFAULT_EFFECTS) },
            rendererOverrides: { ...(baseStyle?.rendererOverrides || {}) },
        };
        const resolvedColor = styleConfig.color;
        if (resolvedColor) {
            if (styleConfig.effects.glowColor) styleConfig.effects.glowColor = resolvedColor;
            if (styleConfig.effects.outlineColor) styleConfig.effects.outlineColor = resolvedColor;
        }
        return styleConfig;
    }

    _getCellId(cell, worldX, worldY) {
        if (!cell) return null;
        if (typeof cell === 'object') {
            const base = cell.id ?? cell.pieceId ?? cell.shapeKey ?? `${worldX}:${worldY}`;
            // Garbage rows from different attackers share shapeKey 'GARBAGE' but differ in color.
            // Fold color into the component key so the flood-fill in _drawCohesiveGrid doesn't
            // merge two differently-coloured garbage regions into one (drawn in a single colour).
            const t = cell.type || cell.shapeKey;
            if ((t === 'GARBAGE' || t === 'CLEAN_GARBAGE') && cell.color) {
                return `${base}:${cell.color}`;
            }
            return base;
        }
        return `${worldX}:${worldY}`;
    }

    _getCellColor(cell, cache) {
        if (!cell || cell === 0) return null;
        if (typeof cell === 'string') {
            if (cell === 'GARBAGE' || cell === 'CLEAN_GARBAGE') return this._garbageColor(cell);
            const fallback = COLORS[cell] || cell;
            return COLORS[cell]
                ? this._getThemedColor(cell, fallback, cache)
                : fallback;
        }
        if (typeof cell === 'number') {
            // A filled cell with no type: drawn in the world's material, never a neutral grey.
            return this._garbageColor('GARBAGE');
        }

        let colorValue = cell.color;
        if (typeof colorValue === 'string' && COLORS[colorValue]) {
            colorValue = COLORS[colorValue];
        }

        if (cell.type) {
            if (cell.type === 'GARBAGE' || cell.type === 'CLEAN_GARBAGE') {
                return this._garbageColor(cell.type, colorValue);
            }
            colorValue = this._getThemedColor(cell.type, colorValue, cache);
        }

        return colorValue || this._garbageColor('GARBAGE');
    }

    /**
     * Garbage in the world's own material, tinted by its sender, as on the main boards
     * (board-look.js).
     * @param {string} type 'GARBAGE' or 'CLEAN_GARBAGE'
     * @param {string} [color] the sender's colour, or the plain grey
     * @returns {string} #rrggbb
     */
    _garbageColor(type, color) {
        const material = this._getStyleManager()?.getWorldGarbage?.() || null;
        const key = `${material}|${type}|${color}`;
        if (!this._garbageColors) this._garbageColors = new Map();
        const cached = this._garbageColors.get(key);
        if (cached) return cached;
        const toInt = (value) => {
            const parsed = Number.parseInt(String(value || '').replace('#', ''), 16);
            return Number.isNaN(parsed) ? null : parsed;
        };
        const plain = !color || color === COLORS.GARBAGE || color === COLORS.CLEAN_GARBAGE;
        const int = garbageMaterialColor(toInt(material), {
            attackerInt: plain ? null : toInt(color),
            clean: type === 'CLEAN_GARBAGE',
        });
        const hex = `#${int.toString(16).padStart(6, '0')}`;
        if (this._garbageColors.size > 64) this._garbageColors.clear();
        this._garbageColors.set(key, hex);
        return hex;
    }

    _getGhostAlpha(gridX, gridY) {
        const minAlpha = 0.1;
        const maxAlpha = 0.35;
        const PULSE_SPEED = 0.005;
        const POSITION_PHASE_SHIFT = 0.45;
        const phase = Date.now() * PULSE_SPEED + (gridX + gridY) * POSITION_PHASE_SHIFT;
        const pulse = 0.5 + 0.5 * Math.sin(phase);
        return minAlpha + (maxAlpha - minAlpha) * pulse;
    }

    startAnimationLoop() {
        if (this.animationFrameId != null) return;
        const animate = () => {
            // A transient paint failure must not stop all opponents for the rest of the match.
            this.animationFrameId = requestAnimationFrame(animate);
            this._animate();
        };
        this.animationFrameId = requestAnimationFrame(animate);
    }

    // The countdown starts this field before the match driver. Both schedule
    // their next frame before rendering, so one reordering at each start keeps
    // the field reading the current frame instead of the previous one.
    scheduleAfterRenderDriver(generation) {
        if (generation == null || this._paintDriver === generation || this.animationFrameId == null) return;
        this.stopAnimationLoop();
        this._paintDriver = generation;
        this.startAnimationLoop();
    }

    stopAnimationLoop() {
        this._paintDriver = null;
        if (this.animationFrameId != null) {
            cancelAnimationFrame(this.animationFrameId);
            this.animationFrameId = null;
        }
    }

    _invalidateBoardPaint() {
        this._paintVersion = (this._paintVersion || 0) + 1;
        this._renderSigs?.clear();
        this._lastNextPieces?.clear();
        this._spotlightSig = null;
        this._refreshPreviews = true;
    }

    _scheduleContextRetry(board) {
        // A context that failed to initialize may never emit contextrestored.
        // Retry on the existing paint loop, without a timer per tile.
        if (board.ctx === null || board.nextCtxs?.includes(null)) {
            board.contextRetryAt ??= performance.now() + 1000;
        } else {
            board.contextRetryAt = null;
        }
    }

    _retryBoardContexts(board) {
        board.contextRetryAt = null;
        if (board.ctx === null) {
            board.ctx = board.canvas.getContext('2d');
            this._renderSigs.delete(board.playerKey);
        }
        if (board.nextCtxs?.includes(null)) {
            const canvases = board.element.querySelectorAll('.opponent-next-piece canvas');
            board.nextCtxs = Array.from(canvases, (canvas) => canvas.getContext('2d'));
            this._lastNextPieces.delete(board.playerKey);
        }
        this._scheduleContextRetry(board);
    }

    _animate() {
        const refreshPreviews = this._refreshPreviews;
        this._refreshPreviews = false;
        let failures;
        for (const playerId of this.watchedPlayers) {
            const player = this._getPlayerById(playerId);
            const board = this.playerBoards.get(playerId);
            if (!player || !board) continue;
            try {
                this._paintWatchedPlayer(playerId, player, board, refreshPreviews);
            } catch (error) {
                // A failed draw can leave a cleared canvas or a partial layer.
                // Even a return to the last good sample must repaint it.
                this._renderSigs.delete(playerId);
                this._lastNextPieces.delete(playerId);
                board.layer = null;
                board.pendingPreview ??= player.nextPieces;
                (failures ??= []).push(error);
            }
        }

        if (this.spotlightCtx) {
            try {
                this._renderSpotlight();
            } catch (error) {
                this._spotlightSig = null;
                this._spotlightScan = null;
                (failures ??= []).push(error);
            }
        }
        // Surface every error after giving the other boards their frame.
        if (failures?.length === 1) throw failures[0];
        if (failures) throw new AggregateError(failures, 'Opponent paint failed');
    }

    _paintWatchedPlayer(playerId, player, board, refreshPreviews) {
        const retry = board.contextRetryAt != null
            && (refreshPreviews || performance.now() >= board.contextRetryAt);
        if (retry) this._retryBoardContexts(board);
        // A theme switch or resize can happen with no new snapshot.
        if (board.pendingPreview || refreshPreviews || retry) {
            this._updateNextQueue(playerId, board, board.pendingPreview ?? player.nextPieces);
            board.pendingPreview = null;
        }
        if (!player.grid || board.ctx === null) return;

        // Compare the same interpolated sample we present, even when several
        // updates arrived between paints or the host kept the grid reference.
        const hash = this._computeBoardHash(player.grid, board, player.blind);
        this._maybeTriggerSettledBoardPulse(playerId, board, player, hash);
        let sig;
        if (this._opponentDirtyCheck) {
            // Repaint only when the board/piece/hidden cells actually changed; everything
            // is event-driven (≈30Hz snapshots), not per-frame. The separate clear-FLASH
            // overlay canvas is unaffected.
            sig = `${hash}|${this._computePieceHash(player.currentPiece)}|${board.hiddenSig}`;
            if (this._renderSigs.get(playerId) === sig) return;
        }

        this._renderMiniBoard(board.ctx, player.grid, player.currentPiece, player.blind, board);
        if (sig) this._renderSigs.set(playerId, sig);
    }

    toggleAutoWatch() {
        this.setAutoWatchEnabled(!this.autoWatchEnabled);
    }

    setAutoWatchEnabled(enabled) {
        const next = Boolean(enabled);
        if (this.autoWatchEnabled === next) return;
        this.autoWatchEnabled = next;
        this._updateAutoWatchUI();

        if (this.autoWatchEnabled) {
            this.autoSelectOpponents({ preserveCurrent: false });
        }
        this._updateSelectionList(undefined, { force: true });
    }

    _setWatchedPlayers(nextList) {
        const normalized = nextList.map((id) => this._normalizeId(id)).filter(Boolean);
        const current = this.watchedPlayers;
        const isSame = normalized.length === current.length
            && normalized.every((id, index) => id === current[index]);
        if (isSame) return false;
        this.watchedPlayers = normalized;
        this.updateDisplay();
        this.updateWatchingCount();
        this._updateSelectionList(undefined, { force: true });
        return true;
    }

    _buildSelectionSignature(playerStates = []) {
        const stateMap = new Map();
        playerStates.forEach((state) => {
            const stateId = this._getPlayerId(state);
            if (!stateId) return;
            stateMap.set(stateId, state);
        });

        const players = this.allPlayers
            .map((player) => {
                const id = this._getPlayerId(player);
                if (!id) return null;
                const state = stateMap.get(id) || player;
                const isAlive = state.isAlive !== false;
                const frags = state.frags || 0;
                return `${id}:${isAlive ? 1 : 0}:${frags}`;
            })
            .filter(Boolean)
            .sort();

        return [
            this.autoWatchEnabled ? 'auto' : 'manual',
            this.watchedPlayers.join(','),
            players.join('|'),
        ].join('#');
    }

    _syncWatchedPlayers() {
        const validIds = new Set(this.allPlayers.map((p) => this._getPlayerId(p)).filter(Boolean));
        this.watchedPlayers = this.watchedPlayers.filter((id) => validIds.has(id));
    }

    _getPlayerById(playerId) {
        const normalizedId = this._normalizeId(playerId);
        return this.allPlayers.find((p) => this._getPlayerId(p) === normalizedId);
    }

    /**
     * Set the local player ID (to exclude from watch list)
     */
    setLocalPlayer(playerId) {
        this.localPlayerId = this._normalizeId(playerId);
    }

    /**
     * Set all players in the match
     * @param {Array} players - Array of player objects { id, name, isAlive, frags, grid }
     */
    /**
     * Set how many opponent boards to show at once. The base grid is 2x2 (4 cells); a
     * spectator / eliminated player watches the FULL roster, so toggle a `full-roster`
     * class that widens the CSS grid to fit up to 8 — otherwise the 5th–8th boards render
     * clipped off-screen (wasted DOM/canvas). Re-runs auto-select so the change takes effect.
     */
    setMaxVisible(n) {
        this.maxVisible = n;
        // Keep the legacy class for any auxiliary styling; the actual grid shape is now
        // driven inline by _applyGridLayout (from the live board count) in updateDisplay.
        this.container?.classList?.toggle('full-roster', n > 4);
        this.autoSelectOpponents({ preserveCurrent: false });
    }

    /**
     * Register a large "spotlight" canvas (the spectator's main board). Once set, a mini-board
     * CLICK selects the spotlight player instead of toggling the watch set, and the chosen
     * player's board is rendered full-size on this canvas by the animation loop.
     * @param {HTMLCanvasElement} canvasEl
     * @param {{ onChange?: (player) => void, garbage?: {meter:HTMLElement, fill:HTMLElement, segments:HTMLElement} }} [opts]
     *   onChange fires when the spotlight player changes; garbage wires the spotlight's pending-garbage meter.
     */
    setSpotlight(canvasEl, { onChange, garbage } = {}) {
        if (!canvasEl) return;
        this._releaseSpotlightLayout();
        this.spotlightCanvas?.removeEventListener?.('contextrestored', this._onCanvasRestored);
        this.spotlightCanvas = canvasEl;
        canvasEl.addEventListener?.('contextrestored', this._onCanvasRestored);
        this.spotlightCtx = canvasEl.getContext('2d');
        this.spotlightMode = true;
        if (onChange) this.onSpotlightChange = onChange;
        // Adapt the passed garbage elements to the {garbageMeter, garbageFill, garbageSegments}
        // shape _updateGarbageMeter reads (the same path the mini-boards use).
        this._spotlightGarbage = garbage && garbage.fill
            ? { garbageMeter: garbage.meter, garbageFill: garbage.fill, garbageSegments: garbage.segments }
            : null;
        this._spotlightGarbageSig = null;
        this._spotlightSig = null;
        this._spotlightShownId = null;
        this._spotlightHeaderSig = null;
        this._resizeSpotlight();
    }

    /**
     * Choose which player the spotlight (main board) shows. Sticky: an explicit pick is kept
     * even after that player is eliminated (a spectator may want to watch their elimination).
     */
    setSpotlightPlayer(playerId) {
        const id = this._normalizeId(playerId);
        if (!id) return;
        this.spotlightPlayerId = id;
        this._spotlightSig = null; // force a repaint
        this._invalidateSpotlightLayout();
        const player = this._getPlayerById(id);
        if (player) {
            this._spotlightShownId = id;
            this._spotlightHeaderSig = `${id}|${player.frags || 0}|${player.isAlive !== false ? 1 : 0}`;
            this._highlightSpotlightBoard(id);
            if (typeof this.onSpotlightChange === 'function') {
                try { this.onSpotlightChange(player); } catch (e) { /* label update is non-essential */ }
            }
        }
        this._resizeSpotlight();
    }

    /**
     * Spotlight the next (1) or previous (-1) board, in the grid's order: a controller's D-pad
     * (a mini-board's click is mouse-only).
     * @param {number} direction
     * @returns {boolean} whether the spotlight moved
     */
    stepSpotlight(direction) {
        const ids = [...this.playerBoards.keys()];
        if (!this.spotlightMode || ids.length === 0 || !direction) return false;
        const current = this._getPlayerId(this._resolveSpotlightPlayer());
        const index = ids.indexOf(current);
        const step = direction > 0 ? 1 : -1;
        const next = index < 0 ? ids[0] : ids[(index + step + ids.length) % ids.length];
        if (!next || next === current) return false;
        this.setSpotlightPlayer(next);
        return true;
    }

    /** The player object the spotlight should currently show (explicit pick, else a default). */
    _resolveSpotlightPlayer() {
        if (this.spotlightPlayerId) {
            const picked = this._getPlayerById(this.spotlightPlayerId);
            if (picked) return picked;
        }
        // Default: a watched, alive player; else any watched; else any player.
        const watched = this.watchedPlayers.map((id) => this._getPlayerById(id)).filter(Boolean);
        return watched.find((p) => p.isAlive !== false) || watched[0] || this.allPlayers[0] || null;
    }

    _highlightSpotlightBoard(pid) {
        this.playerBoards.forEach((board, id) => {
            const el = board.element;
            if (!el) return;
            const on = (id === pid);
            el.classList.toggle('spotlighted', on);
            if (on) {
                // The selection highlight (outline + glow) uses the SELECTED player's colour.
                const color = sanitizeCssColor(this._getPlayerById(id)?.color, '#5eead4');
                el.style.setProperty('--spotlight-color', color);
            } else {
                el.style.removeProperty('--spotlight-color');
            }
        });
    }

    /**
     * Size the spotlight canvas to the largest 1:2 board that fits its stage, as EXPLICIT
     * inline px. We don't use CSS aspect-ratio + height:100% because the flex cross-axis
     * stretch (wide column) + _renderMiniBoard's getBoundingClientRect feedback drove a
     * runaway height (canvas sized by width → 2× tall → overflow). availH is bounded by the
     * viewport so a transient inflated layout can't blow it up.
     */
    _invalidateSpotlightLayout() {
        if (this._spotlightLayout) this._spotlightLayout.dirty = true;
        this._spotlightSig = null;
    }

    _releaseSpotlightLayout() {
        this._spotlightResizeObserver?.disconnect();
        this._spotlightResizeObserver = null;
        this._spotlightVisibilityObserver?.disconnect();
        this._spotlightVisibilityObserver = null;
        const layout = this._spotlightLayout;
        this._spotlightLayout = null;
        // The same card is reused for the next local board. Only undo our own sizing.
        if (layout?.card && layout.appliedWidth && layout.card.style.width === layout.appliedWidth) {
            layout.card.style.width = layout.originalWidth;
        }
    }

    _resizeSpotlight() {
        const canvas = this.spotlightCanvas;
        if (!canvas) return;
        let layout = this._spotlightLayout;
        const detached = (node) => node?.isConnected === false;
        const moved = (node) => node?.contains && !node.contains(canvas);
        if (!layout || layout.canvas !== canvas || detached(layout.card)
            || moved(layout.stage) || moved(layout.panel)) {
            this._releaseSpotlightLayout();
            const stage = canvas.closest('.spectator-spotlight-stage') || canvas.parentElement;
            const panel = canvas.closest('.main-board-panel');
            const card = document.getElementById('online-player-card');
            layout = {
                canvas, stage, panel, card, dirty: true, originalWidth: card?.style.width || '',
            };
            this._spotlightLayout = layout;
            if (typeof ResizeObserver !== 'undefined') {
                this._spotlightResizeObserver = new ResizeObserver(() => {
                    if (this._spotlightLayout === layout) this._invalidateSpotlightLayout();
                });
                if (stage) this._spotlightResizeObserver.observe(stage);
                if (panel && panel !== stage) this._spotlightResizeObserver.observe(panel);
            }
            // The mode shows/hides this container with inline display and switches its
            // spectator classes. Invalidate before the next RAF rather than waiting for
            // the ResizeObserver delivery that follows that frame's layout.
            const visibilityRoot = panel?.closest?.('#online-multiplayer-container') || panel;
            if (visibilityRoot && typeof MutationObserver !== 'undefined') {
                this._spotlightVisibilityObserver = new MutationObserver(() => {
                    if (this._spotlightLayout === layout) this._invalidateSpotlightLayout();
                });
                this._spotlightVisibilityObserver.observe(visibilityRoot, {
                    attributes: true, attributeFilter: ['class', 'style', 'hidden'],
                });
            }
        }
        // Rewiring the meter changes the width reserved beside the canvas, even when
        // the surrounding panel itself has not resized.
        const meter = this._spotlightGarbage?.garbageMeter;
        if (layout.garbage !== this._spotlightGarbage || layout.meter !== meter) {
            layout.garbage = this._spotlightGarbage;
            layout.meter = meter;
            layout.dirty = true;
        }
        if (!layout.dirty) return;
        layout.dirty = false;
        // The canvas now sits inside a board-row (garbage bar + canvas), so measure the STAGE
        // by class, not parentElement (which is the row), for the height/runaway-safe sizing.
        const { stage, panel, card } = layout;
        if (!stage) return;
        // Measure WIDTH from the stable center column (.main-board-panel — a fixed grid track,
        // its width is layout-driven not content-driven) and HEIGHT from the stage (flex:1, it
        // already excludes the header/hint). We must NOT take width from the stage: we shrink the
        // card to hug the board below, which shrinks the stage, which would feed back into a
        // stage-based width measurement (the documented spotlight runaway). The column is constant.
        const fullW = panel ? panel.clientWidth : stage.clientWidth;
        // Reserve room for the pending-garbage bar (20px) + its gap (6px) beside the board so
        // the board + bar together fit the column instead of overflowing it.
        const garbageCol = this._spotlightGarbage ? 26 : 0;
        const availW = fullW - garbageCol;
        const vh = (typeof window !== 'undefined' && window.innerHeight) || stage.clientHeight || 0;
        const availH = Math.min(stage.clientHeight || 0, vh);
        if (availW <= 0 || availH <= 0) return;
        let w = Math.min(availW, Math.floor(availH / 2));
        w = Math.max(40, w);
        const h = w * 2;
        // Match the garbage bar's height to the board so it reads like the main board's meter.
        if (this._spotlightGarbage?.garbageMeter && this._spotlightGarbage.garbageMeter.style.height !== `${h}px`) {
            this._spotlightGarbage.garbageMeter.style.height = `${h}px`;
        }
        // Use !important: a global `.phaser-board-container canvas { width:100% !important }`
        // rule (main.css) would otherwise force the canvas to fill the stage (→ wrong aspect
        // + a getBoundingClientRect feedback blowup). Our explicit 1:2 size must win.
        if (canvas.style.width !== `${w}px` || canvas.style.height !== `${h}px`) {
            canvas.style.setProperty('width', `${w}px`, 'important');
            canvas.style.setProperty('height', `${h}px`, 'important');
            this._spotlightSig = null;
        }
        // Hug the board: shrink the card toward the board width (it's centered by the panel's
        // justify-content) so there are no wide transparent side-gaps showing the theme through
        // the frame. +40 ≈ the host/peer board↔frame margin; clamped so it never exceeds the column.
        if (card) {
            const cardW = `${Math.min(w + 40 + garbageCol, fullW)}px`;
            if (card.style.width !== cardW) {
                card.style.width = cardW;
                layout.appliedWidth = cardW;
            }
        }
    }

    /** Render the spotlight player's board onto the large main-board canvas. */
    _renderSpotlight() {
        if (!this.spotlightCtx) return;
        const player = this._resolveSpotlightPlayer();
        if (!player) {
            this._resizeSpotlight();
            return;
        }

        const pid = this._getPlayerId(player);
        if (pid !== this._spotlightShownId) {
            this._spotlightShownId = pid;
            this._spotlightSig = null;
            this._invalidateSpotlightLayout();
            this._highlightSpotlightBoard(pid);
        }
        // Fire onChange on player switch AND when the header values (frags/alive) change, so
        // the big header stays live while the same player is spotlighted (not frozen at pick).
        const headerSig = `${pid}|${player.frags || 0}|${player.isAlive !== false ? 1 : 0}`;
        if (headerSig !== this._spotlightHeaderSig) {
            this._spotlightHeaderSig = headerSig;
            if (typeof this.onSpotlightChange === 'function') {
                try { this.onSpotlightChange(player); } catch (e) { /* non-essential */ }
            }
            this._invalidateSpotlightLayout();
        }
        this._resizeSpotlight();

        // Pending-garbage meter (mirrors the main board's bar) — updated before the board
        // dirty-check so it stays live even when the board itself hasn't changed this frame.
        this._updateSpotlightGarbage(player);

        if (!player.grid) return;

        let sig;
        if (this._opponentDirtyCheck) {
            this._spotlightScan ??= {};
            const hash = this._computeBoardHash(player.grid, this._spotlightScan, player.blind);
            sig = `${hash}|${this._computePieceHash(player.currentPiece)}|${this._spotlightScan.hiddenSig}`;
            if (this._spotlightSig === sig) return;
        }

        this._renderMiniBoard(this.spotlightCtx, player.grid, player.currentPiece, player.blind, this._spotlightScan);
        if (sig) this._spotlightSig = sig;
    }

    /**
     * Drive the spotlight's pending-garbage bar from the watched player. Reuses the same
     * _updateGarbageMeter path as the mini-boards, but only repaints when the amount/queue
     * actually changes (the meter is checked every RAF, so a per-frame innerHTML rebuild of the
     * segments would be wasteful).
     */
    _updateSpotlightGarbage(player) {
        const g = this._spotlightGarbage;
        if (!g || !g.garbageFill || !player) return;
        this._updateGarbageMeter(g, player);
    }

    setPlayers(players) {
        // Filter out the local player
        this.allPlayers = players.filter((p) => {
            const id = this._getPlayerId(p);
            return id && id !== this.localPlayerId;
        });
        if (this.autoWatchEnabled) {
            this.autoSelectOpponents();
        } else {
            this._syncWatchedPlayers();
            this.updateDisplay();
            this.updateWatchingCount();
            this._updateSelectionList(this.allPlayers, { force: true });
        }
    }

    /**
     * Auto-select up to 4 opponents (prioritize alive players)
     */
    autoSelectOpponents({ preserveCurrent = true } = {}) {
        if (!this.autoWatchEnabled) return;
        // setPlayers owns roster order. Keep values separate from the mutable
        // seats and only rebuild this small array when we actually select.
        this._autoAlive = this.allPlayers.map((player) => player.isAlive !== false);
        // Everyone fits: the roster's order, so a knock-out never reshuffles the field.
        if (this.allPlayers.length <= this.maxVisible) {
            this._setWatchedPlayers(this.allPlayers.map((p) => this._getPlayerId(p)));
            return;
        }
        const alive = this.allPlayers.filter((p) => p.isAlive !== false);
        const dead = this.allPlayers.filter((p) => p.isAlive === false);

        // Keep currently watched alive players if possible
        const currentAlive = preserveCurrent
            ? this.watchedPlayers.filter((id) => alive.some((p) => this._getPlayerId(p) === id))
            : [];

        // Fill remaining slots with other alive players
        const newAlive = alive
            .filter((p) => !currentAlive.includes(this._getPlayerId(p)))
            .slice(0, this.maxVisible - currentAlive.length)
            .map((p) => this._getPlayerId(p));

        const nextWatched = [...currentAlive, ...newAlive];

        // If still room, add dead players
        if (nextWatched.length < this.maxVisible) {
            const additionalDead = dead
                .filter((p) => !nextWatched.includes(this._getPlayerId(p)))
                .slice(0, this.maxVisible - nextWatched.length)
                .map((p) => this._getPlayerId(p));
            nextWatched.push(...additionalDead);
        }

        this._setWatchedPlayers(nextWatched);
    }

    /**
     * Toggle watching a specific player
     */
    toggleWatch(playerId) {
        const normalizedId = this._normalizeId(playerId);
        if (!normalizedId) return;

        if (this.autoWatchEnabled) {
            this.setAutoWatchEnabled(false);
        }

        const index = this.watchedPlayers.indexOf(normalizedId);

        if (index !== -1) {
            // Already watching - remove
            this.watchedPlayers.splice(index, 1);
        } else {
            const player = this._getPlayerById(normalizedId);
            if (!player) return;
            // Not watching - add (replace oldest if at max)
            if (this.watchedPlayers.length >= this.maxVisible) {
                this.watchedPlayers.shift();
            }
            this.watchedPlayers.push(normalizedId);
        }
        this.updateDisplay();
        this.updateWatchingCount();
        this._updateSelectionList(undefined, { force: true });
    }

    /**
     * Update the display of mini-boards
     */
    updateDisplay() {
        if (!this.container) return;

        console.log('[OpponentWatch] Updating display. Watched:', this.watchedPlayers);

        // Phase 1+2: dispose per-opponent clear-effect overlays before tearing down the
        // boards (removes their overlay canvas/textLayer + stops their idle-gated RAF).
        this._boardEffects.forEach((fx) => { try { fx.destroy(); } catch (e) { /* noop */ } });
        this._boardEffects.clear();

        // Clear container
        this.container.innerHTML = '';
        this.playerBoards.forEach(cancelDeathAnimation);
        this.playerBoards.clear();

        // Create mini-board for each watched player
        this.watchedPlayers.forEach((playerId) => {
            const player = this._getPlayerById(playerId);
            if (!player) {
                console.warn(`[OpponentWatch] Player ${playerId} not found in allPlayers!`);
                return;
            }

            const boardEl = this._createMiniBoardElement(player);
            this.container.appendChild(boardEl);

            const canvas = boardEl.querySelector('canvas.opponent-grid');
            const nextCanvases = Array.from(boardEl.querySelectorAll('.opponent-next-piece canvas'));
            const garbageMeter = boardEl.querySelector('.opponent-garbage-meter');
            const garbageFill = boardEl.querySelector('.opponent-garbage-fill');
            const garbageSegments = boardEl.querySelector('.opponent-garbage-segments');
            const boardFrame = boardEl.querySelector('.opponent-grid-frame');
            const playerKey = this._getPlayerId(player);

            // Store using the original ID from the player object to match updateFromState
            const board = {
                playerKey,
                canvas,
                ctx: canvas.getContext('2d'),
                nextCtxs: nextCanvases.map((c) => c.getContext('2d')),
                garbageMeter,
                garbageFill,
                garbageSegments,
                frame: boardFrame,
                isEliminated: player.isAlive === false || this._knockedOut?.has(playerKey),
                deathAnimationActive: false,
                settledGridHash: player.grid ? this._computeBoardHash(player.grid) : null,
                settledCellCount: player.grid ? this._countOccupiedCells(player.grid) : null,
                name: player.name,
                element: boardEl,
            };
            this.playerBoards.set(playerKey, board);
            this._scheduleContextRetry(board);

            // Phase 1+2: attach a transient clear-FLASH/combo overlay to this opponent's
            // frame. It paints on its OWN overlay canvas (z-12) over the mini-board and
            // never writes player.grid, so the snapshot/interp path keeps owning the grid.
            if (boardFrame) {
                try {
                    const fxW = canvas.width || canvas.clientWidth || 80;
                    const fxH = canvas.height || canvas.clientHeight || 160;
                    this._boardEffects.set(playerKey, new CanvasBoardEffects(boardFrame, {
                        width: fxW,
                        height: fxH,
                        blockSize: fxW / 10,
                        baseCanvas: canvas,
                    }));
                } catch (e) {
                    // Effects are non-essential — never let them break the board render.
                }
            }

            // Initial render
            if (player.grid) {
                this._renderMiniBoard(board.ctx, player.grid, player.currentPiece, player.blind);
            }
            if (player.nextPieces && board.nextCtxs) {
                this._renderNextQueue(board.nextCtxs, player.nextPieces);
            }
            this._updateGarbageMeter(board, player);
        });

        // Shape the grid to the actual number of boards, then recalculate canvas sizes now
        // that boards are in the DOM (dynamic chrome measurement needs rendered elements).
        this._applyGridLayout(this.watchedPlayers.length);
        this._handleResize();
    }

    /**
     * Update watching count display
     */
    updateWatchingCount() {
        const countEl = document.getElementById('watching-count');
        if (countEl) {
            countEl.textContent = `${this.watchedPlayers.length}/${this.maxVisible}`;
        }
    }

    /**
     * Create a mini-board DOM element for a player
     */
    _createMiniBoardElement(player) {
        const div = document.createElement('div');
        const playerId = this._getPlayerId(player);
        // A late joiner waiting to spawn is isAlive:false but NOT eliminated — start in the
        // "waiting" state (the next updateFromState attaches the Next round card), not "dead".
        const startWaiting = player.awaitingSpawn === true;
        const startDead = player.isAlive === false && !startWaiting;
        div.className = `opponent-mini-board ${startDead ? 'dead' : ''} ${startWaiting ? 'waiting' : ''}`.trim();
        div.dataset.playerId = playerId;

        // Colours come from peers; only a hex colour may reach CSS (peerColor). The walls get
        // a deepened one if it is light blue (board-walls.js).
        if (player.color) applyPlayerColor(div, sanitizeCssColor(player.color));
        div.innerHTML = `
            <div class="opponent-plate">
                <span class="opponent-name">${this._escapeHtml(player.name)}</span>
                <span class="opponent-frags">${fragLabel(player.frags, this._compactPlates())}</span>
            </div>
            <div class="opponent-next-queue">
                <div class="opponent-next-pieces">
                    <div class="opponent-next-piece highlight"><canvas></canvas></div>
                    <div class="opponent-next-piece"><canvas></canvas></div>
                    <div class="opponent-next-piece"><canvas></canvas></div>
                </div>
            </div>
            <div class="opponent-grid-frame">
                <div class="opponent-garbage-meter">
                    <div class="opponent-garbage-fill"></div>
                    <div class="opponent-garbage-segments"></div>
                    <div class="opponent-garbage-glow"></div>
                </div>
                <canvas class="opponent-grid"></canvas>
                <div class="opponent-well" aria-hidden="true"></div>
            </div>
        `;

        // A spectator picks the spotlight's board; everyone is already in the field.
        div.onclick = () => {
            if (this.spotlightMode) this.setSpotlightPlayer(playerId);
        };

        // Reflect current spotlight selection on freshly (re)built boards (in the player's colour).
        if (this.spotlightMode && this._spotlightShownId === playerId) {
            div.classList.add('spotlighted');
            div.style.setProperty('--spotlight-color', sanitizeCssColor(player.color, '#5eead4'));
        }

        return div;
    }

    /**
     * Update all mini-boards from network state
     * @param {Array} playerStates - Array of player state objects
     * @param {{garbage?: boolean}} [options] - garbage: false leaves the garbage meters to
     *   the render frame, their one writer: the snapshot's bare count and the frame's
     *   coloured queue never matched, so each rebuilt the meter after the other (audit P3).
     */
    updateFromState(playerStates, { garbage = true } = {}) {
        if (!playerStates) return;

        // Sync allPlayers with latest state to ensure fresh data when swapping
        playerStates.forEach((state) => {
            const stateId = this._getPlayerId(state);
            if (!stateId) return;
            const player = this.allPlayers.find((p) => this._getPlayerId(p) === stateId);
            if (player) {
                const preservedId = player.id;
                Object.assign(player, state);
                player.id = preservedId;
            }
        });

        // A stats-only packet says nothing about a respawn. Compare the
        // merged roster once, regardless of packet order or duplicate IDs.
        if (this.autoWatchEnabled && this.allPlayers.some(
            (player, i) => (player.isAlive !== false) !== this._autoAlive[i],
        )) {
            this.autoSelectOpponents();
        }

        playerStates.forEach((state) => {
            const stateId = this._getPlayerId(state);
            if (!stateId) return;
            const board = this.playerBoards.get(stateId);
            if (board) {
                const hud = this._getBoardHudNodes(board);
                // Coalesce snapshots and interpolated samples before reading
                // layout and drawing the three preview canvases.
                if (state.nextPieces) {
                    if (this.animationFrameId != null) {
                        board.pendingPreview = state.nextPieces;
                    } else {
                        board.pendingPreview = null;
                        this._updateNextQueue(stateId, board, state.nextPieces);
                    }
                }

                // Update alive status. A late joiner WAITING to spawn next round is isAlive:false
                // but NOT eliminated — show a distinct "next round" overlay, NEVER the skull.
                const isWaiting = state.awaitingSpawn === true;
                const isDead = (state.isAlive === false || this._knockedOut?.has(stateId)) && !isWaiting;
                const wasDead = board.isEliminated === true;
                if (isWaiting || board.isWaiting) this._setBoardClass(board, 'waiting', isWaiting);

                // Waiting overlay (idempotent). Switching to waiting clears any stale death overlay.
                if (isWaiting && !board.isWaiting) {
                    board.isWaiting = true;
                    if (wasDead) { board.isEliminated = false; this._clearOpponentDeathState(board); }
                    this.setOpponentDeadState(stateId, false);
                    this._setBoardClass(board, 'dead', false);
                    this._setBoardClass(board, 'waiting', true);
                    this._showOpponentWaitingOverlay(board);
                } else if (!isWaiting && board.isWaiting) {
                    board.isWaiting = false;
                    this._setBoardClass(board, 'waiting', false);
                    this._clearOpponentWaitingOverlay(board);
                }

                if (!isWaiting) {
                    if (isDead && !wasDead) {
                        board.isEliminated = true;
                        this._setBoardClass(board, 'dead', true);
                        this.setOpponentDeadState(stateId, true);
                        this._showOpponentDeathAnimation(board);
                    } else if (!isDead && wasDead) {
                        board.isEliminated = false;
                        this._setBoardClass(board, 'dead', false);
                        this.setOpponentDeadState(stateId, false);
                        this._clearOpponentDeathState(board);
                    } else if (isDead) {
                        this._setBoardClass(board, 'dead', true);
                        this.setOpponentDeadState(stateId, true);
                        this._ensureOpponentDeathOverlay(board);
                    } else {
                        this._setBoardClass(board, 'dead', false);
                        this.setOpponentDeadState(stateId, false);
                    }
                }

                // Update disconnect status
                const isDisconnected = Boolean(state.isDisconnected);
                if (hud.disconnected !== isDisconnected) {
                    hud.disconnected = isDisconnected;
                    if (isDisconnected) this._showDisconnectOverlay(board);
                    else this._hideDisconnectOverlay(board);
                }

                // Update frags display
                const frags = fragLabel(state.frags, this._compactPlates());
                if (hud.fragsEl && hud.frags !== frags) {
                    hud.fragsEl.textContent = frags;
                    hud.frags = frags;
                }

                // The player's colour: the stylesheet draws the well's walls (--player-wall), the
                // plate's edge and the next tile from it (keystone-online.css).
                if (state.color && hud.color !== state.color) {
                    hud.color = state.color;
                    applyPlayerColor(board.element, sanitizeCssColor(state.color));
                }

                if (garbage) this._updateGarbageMeter(board, state);
            }
        });

        // Update selection list
        this._updateSelectionList(playerStates);
    }

    _getBoardHudNodes(board) {
        const { element } = board;
        let { _hud: hud } = board;
        const owns = (node) => !node || !element.contains || element.contains(node);
        const sameElement = hud?.element === element;
        if (sameElement && hud.complete && owns(hud.fragsEl) && owns(hud.gridCanvas)
            && owns(hud.highlightPiece) && owns(board.garbageMeter)
            && owns(board.garbageFill) && owns(board.garbageSegments) && owns(board.frame)
            && (!board.nextCtxs || board.nextCtxs.every((ctx) => owns(ctx?.canvas)))) return hud;

        const garbageRequired = Boolean(hud?.garbageRequired
            || board.garbageMeter || board.garbageFill || board.garbageSegments);
        hud = {
            element,
            garbageRequired,
            fragsEl: element.querySelector('.opponent-frags'),
            gridCanvas: element.querySelector('canvas.opponent-grid'),
            highlightPiece: element.querySelector('.opponent-next-piece.highlight'),
            classes: {},
        };
        const rewire = (key, selector) => {
            if ((!sameElement && board._hud) || !owns(board[key])
                || (garbageRequired && key !== 'frame' && !board[key])) {
                board[key] = element.querySelector(selector);
            }
        };
        rewire('garbageMeter', '.opponent-garbage-meter');
        rewire('garbageFill', '.opponent-garbage-fill');
        rewire('garbageSegments', '.opponent-garbage-segments');
        rewire('frame', '.opponent-grid-frame');
        if (board._hud && element.querySelectorAll
            && (!sameElement || board.nextCtxs?.some((ctx) => !owns(ctx?.canvas)))) {
            board.nextCtxs = Array.from(element.querySelectorAll('.opponent-next-piece canvas'))
                .map((canvas) => canvas.getContext('2d'));
            this._lastNextPieces?.delete(board.playerKey);
        }
        if (hud.gridCanvas && board.canvas !== hud.gridCanvas) {
            board.canvas = hud.gridCanvas;
            if (hud.gridCanvas.getContext) board.ctx = hud.gridCanvas.getContext('2d');
            this._renderSigs?.delete(board.playerKey);
        }
        this._scheduleContextRetry(board);
        // A card can temporarily lose a child during replacement. Retry incomplete
        // markup until it is restored instead of retaining a cached null forever.
        hud.complete = Boolean(hud.fragsEl && hud.gridCanvas && hud.highlightPiece
            && (!garbageRequired || (board.garbageMeter && board.garbageFill && board.garbageSegments)));
        board._hud = hud;
        return hud;
    }

    _setBoardClass(board, name, enabled) {
        const { classes } = board._hud;
        if (classes[name] === enabled) return;
        classes[name] = enabled;
        if (enabled) board.element.classList.add(name);
        else board.element.classList.remove(name);
    }

    // keystone-online.css hides the two later previews on small and medium
    // stations. A layout change invalidates all previews, so expanding the
    // field repaints from the player's full queue even between snapshots.
    _visiblePreviewSlots() {
        return this._fieldLayout && fieldSizeClass(this._fieldLayout.block) !== 'l' ? 1 : 3;
    }

    _updateNextQueue(playerId, board, nextPieces) {
        if (!nextPieces || !board.nextCtxs) return;
        // Interpolation offers the same queue every frame. Remember the
        // visible values only after a successful paint, including an empty queue.
        const last = this._lastNextPieces.get(playerId);
        const count = Math.min(nextPieces.length, this._visiblePreviewSlots());
        if (last?.length === count) {
            let i = 0;
            while (i < count && last[i] === nextPieces[i]) i++;
            if (i === count) return;
        }
        this._renderNextQueue(board.nextCtxs, nextPieces);
        this._lastNextPieces.set(playerId, nextPieces.slice(0, count));
    }

    /**
     * Render next queue for opponent into individual piece canvases
     */
    _renderNextQueue(ctxs, nextPieces) {
        if (!ctxs || !ctxs.length || !nextPieces) return;

        const slots = Math.min(ctxs.length, this._visiblePreviewSlots());

        for (let i = 0; i < Math.min(slots, nextPieces.length); i++) {
            const ctx = ctxs[i];
            if (!ctx) continue;
            const { canvas } = ctx;

            // CSS sets the pixel size of the canvas, we just need to match internal res
            const rect = canvas.getBoundingClientRect();
            // Fallbacks based on CSS
            const fallbackSizes = [36, 28, 22]; // First piece is bigger
            const displayWidth = Math.floor(rect.width) || fallbackSizes[i];
            const displayHeight = Math.floor(rect.height) || fallbackSizes[i];

            if (canvas.width !== displayWidth || canvas.height !== displayHeight) {
                canvas.width = displayWidth;
                canvas.height = displayHeight;
            }

            ctx.clearRect(0, 0, canvas.width, canvas.height);
            ctx.imageSmoothingEnabled = false;

            const shapeKey = nextPieces[i];
            const shape = SHAPES[shapeKey];
            if (!shape) continue;

            const rows = shape.length;
            const cols = shape[0].length;

            // Dynamic block size based on slot size to fill it well
            const padding = 2; // 2px padding inside the box
            const maxBlockWidth = Math.floor((displayWidth - padding * 2) / cols);
            const maxBlockHeight = Math.floor((displayHeight - padding * 2) / rows);

            // Scale first piece slightly differently if desired, but min works best
            const blockSize = Math.min(maxBlockWidth, maxBlockHeight);

            const pieceWidth = cols * blockSize;
            const pieceHeight = rows * blockSize;
            const startX = Math.round((displayWidth - pieceWidth) / 2);
            const startY = Math.round((displayHeight - pieceHeight) / 2);

            const styleConfig = this._getStyleConfig(shapeKey);
            drawPieceSolid(ctx, shape, startX, startY, blockSize, styleConfig);
        }

        // Clear any remaining slots
        for (let i = nextPieces.length; i < slots; i++) {
            const ctx = ctxs[i];
            if (ctx && ctx.canvas) {
                ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
            }
        }
    }

    _updateGarbageMeter(board, state) {
        if (!board || !board.garbageFill) return;

        const queue = state?.garbageQueue;
        const isQueue = queue && typeof queue.getTotalLines === 'function';
        const rawAmount = state?.garbagePending ?? state?.pendingGarbage ?? 0;
        const amount = isQueue ? queue.getTotalLines() : Number(rawAmount || 0);

        let shown = board._garbageShown;
        if (!shown || shown.fill !== board.garbageFill || shown.meter !== board.garbageMeter
            || shown.segments !== board.garbageSegments) {
            shown = { fill: board.garbageFill, meter: board.garbageMeter, segments: board.garbageSegments };
            board._garbageShown = shown;
        }
        const changed = shown.amount !== amount;
        if (board.garbageSegments && (changed || isQueue || shown.colors?.length)) {
            // Cache only the ordered colors that draw the segments. A new
            // queue can be equivalent, or one row can change color in place.
            shown.colors ??= [];
            const { colors } = shown;
            let index = 0;
            let repaint = changed;
            if (isQueue && amount > 0) {
                for (const entry of queue.entries) {
                    if (entry.type !== 'line') continue;
                    const color = typeof entry.color === 'string' && entry.color ? entry.color : '#808080';
                    if (colors[index] !== color) {
                        colors[index] = color;
                        repaint = true;
                    }
                    index += 1;
                }
            }
            if (colors.length !== index) {
                colors.length = index;
                repaint = true;
            }
            if (repaint) this._renderGarbageSegments(board.garbageSegments, isQueue ? queue : null, amount);
        }
        if (!changed) return;
        shown.amount = amount;
        const height = Math.min(100, (amount / 20) * 100);
        if (shown.height !== height) {
            board.garbageFill.style.height = `${height}%`;
            shown.height = height;
        }

        if (board.garbageMeter) {
            const pending = amount > 0;
            const warning = amount >= 8;
            if (shown.pending !== pending) board.garbageMeter.classList.toggle('pending', pending);
            if (shown.warning !== warning) board.garbageMeter.classList.toggle('warning', warning);
            shown.pending = pending;
            shown.warning = warning;
        }
    }

    _renderGarbageSegments(container, garbageQueue, totalLines) {
        container.innerHTML = '';
        if (!garbageQueue || totalLines <= 0) return;

        const lineEntries = garbageQueue.entries.filter((entry) => entry.type === 'line');
        if (lineEntries.length === 0) return;

        const segments = [];
        lineEntries.forEach((entry) => {
            const color = sanitizeCssColor(entry.color, '#808080');
            const last = segments[segments.length - 1];
            if (last && last.color === color) {
                last.lines += 1;
            } else {
                segments.push({
                    color,
                    lines: 1,
                });
            }
        });

        const maxLines = 20;
        const scale = totalLines > maxLines ? maxLines / totalLines : 1;

        segments.forEach((segment) => {
            const height = ((segment.lines * scale) / maxLines) * 100;
            const div = document.createElement('div');
            div.className = 'opponent-garbage-segment';
            div.style.height = `${height}%`;
            div.style.background = segment.color;
            container.appendChild(div);
        });
    }

    /**
     * An opponent knocked out: their board takes a coral strike and shakes, then the
     * compact Out card settles over it (ui/keystone/out-card.js).
     */
    _showOpponentDeathAnimation(board, killerName = null) {
        const container = board?.frame || board?.element;
        if (!container) return;

        if (container.querySelector('.death-overlay')) {
            return;
        }

        cancelDeathAnimation(board);
        board.deathAnimationActive = true;
        container.classList.add('death-shake', 'is-struck');
        board.shakeTimer = setTimeout(() => {
            board.shakeTimer = null;
            container.classList.remove('death-shake', 'is-struck');
        }, 650);

        board.outCardTimer = setTimeout(() => {
            board.outCardTimer = null;
            board.deathAnimationActive = false;
            if (!board.isEliminated || this.playerBoards.get(board.playerKey) !== board) return;
            this._createOpponentDeathOverlay(container, killerName);
        }, 500);
    }

    _createOpponentDeathOverlay(container, killerName = null) {
        if (container.querySelector('.death-overlay')) {
            return;
        }
        showOutCard(container, createOutCard(document, {
            cause: killerName ? `By ${killerName}` : null,
            compact: true,
        }));
    }

    _ensureOpponentDeathOverlay(board) {
        if (!board || board.deathAnimationActive) return;
        const container = board.frame || board.element;
        if (!container) return;
        this._createOpponentDeathOverlay(container, this._knockedOut?.get(board.playerKey) ?? null);
    }

    /** The match's game type: it decides what a waiting player's tile says (waitingTileWords). */
    setFreeForAll(freeForAll) {
        this.freeForAll = freeForAll === true;
    }

    // A player waiting to come in (a late joiner, or one back after a blip) — NOT eliminated:
    // an aqua card, never the Out card.
    _showOpponentWaitingOverlay(board) {
        if (!board) return;
        const container = board.frame || board.element;
        if (!container || container.querySelector('.waiting-overlay')) return;
        showStatusCard(container, createStatusCard(document, {
            ...waitingTileWords(this.freeForAll),
            compact: true,
            tone: 'aqua',
            marker: 'waiting-overlay',
        }));
    }

    _clearOpponentWaitingOverlay(board) {
        const container = board?.frame || board?.element;
        if (!container) return;
        const overlay = container.querySelector('.waiting-overlay');
        if (overlay) overlay.remove();
    }

    _showDisconnectOverlay(board) {
        const container = board.frame || board.element;
        if (!container || container.querySelector('.disconnect-overlay')) return;
        showStatusCard(container, createStatusCard(document, {
            title: 'Offline', note: 'Connection lost', compact: true, tone: 'slate', marker: 'disconnect-overlay',
        }));
    }

    _hideDisconnectOverlay(board) {
        const container = board.frame || board.element;
        if (!container) return;
        const overlay = container.querySelector('.disconnect-overlay');
        if (overlay) {
            overlay.remove();
        }
    }

    _clearOpponentDeathState(board) {
        cancelDeathAnimation(board);
        const container = board.frame || board.element;
        if (!container) return;
        if (board?.playerKey) {
            this.setOpponentDeadState(board.playerKey, false);
        }

        const deathOverlay = container.querySelector('.death-overlay');
        if (deathOverlay) {
            deathOverlay.remove();
        }

        container.classList.remove('death-shake', 'is-struck');
    }

    /**
     * Update the selection list for watched/unwatched opponents
     */
    _updateSelectionList(playerStates, { force = false } = {}) {
        const selectionContainer = document.getElementById('opponent-selection-popup');

        if (!selectionContainer) return;
        this.popup = selectionContainer;

        const signature = this._buildSelectionSignature(playerStates || this.allPlayers);
        if (!force && signature && signature === this.selectionSignature) {
            return;
        }
        this.selectionSignature = signature;

        const players = this.allPlayers;
        if (players.length === 0) {
            selectionContainer.innerHTML = '<div class="selection-empty">No opponents yet.</div>';
            return;
        }

        const stateMap = new Map();
        (playerStates || []).forEach((state) => {
            const stateId = this._getPlayerId(state);
            if (stateId) {
                stateMap.set(stateId, state);
            }
        });

        const watchedSet = new Set(this.watchedPlayers);
        const watched = [];
        const available = [];

        players.forEach((player) => {
            const id = this._getPlayerId(player);
            if (!id) return;
            if (watchedSet.has(id)) {
                watched.push(player);
            } else {
                available.push(player);
            }
        });

        const hint = this.autoWatchEnabled
            ? 'Auto Watch is on. Manual picks switch to Manual mode.'
            : `Manual mode. Pick up to ${this.maxVisible} opponents.`;

        const renderRows = (list, isWatched) => list.map((player) => {
            const id = this._getPlayerId(player);
            const state = stateMap.get(id) || player;
            const isDead = state.isAlive === false && state.awaitingSpawn !== true;
            const toggleLabel = isWatched ? '-' : '+';
            return `
                <button class="opponent-selection-item ${isWatched ? 'watched' : ''} ${isDead ? 'dead' : ''}"
                    type="button" data-player-id="${escapeAttribute(id)}" aria-pressed="${isWatched}">
                    <span class="selection-toggle">${toggleLabel}</span>
                    <span class="selection-name">${this._escapeHtml(player.name)}</span>
                    <span class="selection-frags">${fragLabel(state.frags)}</span>
                </button>
            `;
        }).join('');

        const watchedSection = watched.length
            ? `
                <div class="selection-group">
                    <div class="selection-group-title">Watching (${this.watchedPlayers.length}/${this.maxVisible})</div>
                    ${renderRows(watched, true)}
                </div>
            `
            : '';

        const availableSection = available.length
            ? `
                <div class="selection-group">
                    <div class="selection-group-title">Available (${available.length})</div>
                    ${renderRows(available, false)}
                </div>
            `
            : '<div class="selection-empty">All opponents are currently watched.</div>';

        selectionContainer.innerHTML = `
            <div class="selection-header">
                <div class="selection-title">Select opponents</div>
                <div class="selection-hint">${hint}</div>
            </div>
            <div class="selection-list">
                ${watchedSection}
                ${availableSection}
            </div>
            <div class="selection-footer">${this.watchedPlayers.length}/${this.maxVisible} watching</div>
        `;

        if (!this.popup) {
            this.popup = selectionContainer;
        }
    }

    /**
     * Render a mini-board to canvas
     * Uses 8px block size for compact display
     */
    _renderMiniBoard(ctx, grid, currentPiece, blind, scan) {
        if (!ctx || !grid) return;

        // The online field sets these exact CSS dimensions in _handleResize.
        // Reading each tile's bounds here can force layout after a HUD write and
        // includes transient transforms such as a shake. Spotlight sizes separately.
        const { canvas } = ctx;
        const block = ctx === this.spotlightCtx ? 0 : (this._fieldLayout?.block || 0);
        let displayWidth = block * 10;
        let displayHeight = block * 20;
        if (!block) {
            const rect = canvas.getBoundingClientRect();
            displayWidth = Math.floor(rect.width)
                || parseFloat(getComputedStyle(canvas).getPropertyValue('--mini-canvas-width-px')) || 80;
            displayHeight = Math.floor(rect.height)
                || parseFloat(getComputedStyle(canvas).getPropertyValue('--mini-canvas-height-px')) || 160;
        }

        if (canvas.width !== displayWidth || canvas.height !== displayHeight) {
            canvas.width = displayWidth;
            canvas.height = displayHeight;
            // Phase 1+2: keep this opponent's clear-FLASH overlay matched to the resized
            // mini canvas so the row stripes line up (match by baseCanvas).
            if (this._boardEffects && this._boardEffects.size) {
                this._boardEffects.forEach((fx) => {
                    if (fx.baseCanvas === canvas) fx.resize(displayWidth, displayHeight, displayWidth / 10);
                });
            }
        }

        // The board is ALWAYS exactly 10 blocks wide.
        // Calculate dynamic block size based on the new, true canvas width.
        const blockSize = canvas.width / 10;

        const layer = this._settledLayer(ctx, grid, blind, scan);
        if (layer?.canvas) {
            ctx.clearRect(0, 0, canvas.width, canvas.height);
            ctx.imageSmoothingEnabled = false;
            ctx.drawImage(layer.canvas, 0, 0);
        } else {
            this._paintSettledGrid(ctx, grid, blind, layer?.parts);
        }

        if (currentPiece && currentPiece.shape) {
            const ghostY = this._calculateGhostY(currentPiece, grid);
            if (ghostY > Math.round(Number(currentPiece.y) || 0)) {
                this._drawGhostPiece(ctx, currentPiece, ghostY, blockSize, this._colorCache);
            }
            this._drawCurrentPiece(ctx, currentPiece, blockSize, this._colorCache);
        }
    }

    _paintSettledGrid(ctx, grid, blind, parts) {
        const { width, height } = ctx.canvas;
        ctx.clearRect(0, 0, width, height);
        ctx.imageSmoothingEnabled = false;
        ctx.fillStyle = 'rgba(10, 15, 25, 0.6)';
        ctx.fillRect(0, 0, width, height);
        const cells = parts?.length ? grid : visibleGrid(grid, blind);
        this._drawCohesiveGrid(ctx, cells, width / 10, this._colorCache, parts);
    }

    // One background per visible tile or spotlight. Keep the ghost, current piece
    // and effects live while the stack is unchanged between locks.
    _settledLayer(ctx, grid, blind, scan) {
        if (!this._opponentDirtyCheck || !scan?.occupied || !ctx.drawImage || !this._getStyleManager()) return null;
        const { width, height } = ctx.canvas;
        const key = `${scan.paintHash}|${scan.hiddenSig}|${width}x${height}|${this._paintVersion}`;
        if (scan.layer?.paint?.isContextLost?.()) return null;
        if (scan.layer?.key === key) return scan.layer;

        // Pulse opacity samples the clock in drawPieceSolid. Retain just the
        // shapes and styles for an animated palette, never its pixels.
        const style = this._getStyleConfig('I');
        if (style.renderMode === 'glow' && (style.effects?.pulse || style.rendererOverrides?.canvas?.pulse)) {
            scan.layer = { key, parts: [] };
            return scan.layer;
        }
        if (!scan.layer?.canvas) {
            const canvas = document.createElement('canvas');
            const paint = canvas.getContext?.('2d');
            if (!paint) return null;
            const layer = { canvas, paint, key: null };
            canvas.addEventListener?.('contextlost', () => { layer.key = null; });
            scan.layer = layer;
        }
        const { layer } = scan;
        if (layer.canvas.width !== width || layer.canvas.height !== height) {
            layer.canvas.width = width;
            layer.canvas.height = height;
        }
        this._paintSettledGrid(layer.paint, grid, blind);
        layer.key = key;
        return layer;
    }

    _drawCohesiveGrid(ctx, grid, blockSize, colorCache, parts) {
        if (parts?.length) {
            for (const part of parts) {
                drawPieceSolid(ctx, part.shape, part.x, part.y, blockSize, part.style);
            }
            return;
        }
        if (!grid || grid.length === 0) return;

        const rows = grid.length;
        const cols = grid[0] ? grid[0].length : 0;
        if (cols === 0) return;

        // A cell enters the queue once. Reuse its flat index for the final
        // shape, without allocating coordinates or neighbors for every block.
        const cells = rows * cols;
        if (!this._componentQueue || this._componentQueue.length < cells) {
            this._componentQueue = new Uint32Array(cells);
            this._componentVisited = new Uint8Array(cells);
        }
        const visited = this._componentVisited;
        const queue = this._componentQueue;
        visited.fill(0, 0, cells);
        let count;
        let cellId;
        const visit = (x, y) => {
            const index = y * cols + x;
            if (visited[index]) return;
            const neighbor = grid[y]?.[x];
            if (!neighbor || this._getCellId(neighbor, x, y) !== cellId) return;
            visited[index] = 1;
            queue[count++] = index;
        };

        for (let row = 4; row < rows; row++) {
            const gridRow = grid[row];
            if (!gridRow) continue;

            for (let col = 0; col < cols; col++) {
                const index = row * cols + col;
                const cell = gridRow[col];
                if (!cell || visited[index]) continue;

                cellId = this._getCellId(cell, col, row);
                const cellColor = this._getCellColor(cell, colorCache);
                const cellType = typeof cell === 'object' ? (cell.type || cell.shapeKey || cell.color) : cell;
                visited[index] = 1;
                queue[0] = index;
                count = 1;

                let minX = col;
                let maxX = col;
                let minY = row;
                let maxY = row;

                for (let head = 0; head < count; head++) {
                    const x = queue[head] % cols;
                    const y = Math.floor(queue[head] / cols);
                    minX = Math.min(minX, x);
                    maxX = Math.max(maxX, x);
                    minY = Math.min(minY, y);
                    maxY = Math.max(maxY, y);

                    if (x + 1 < cols) visit(x + 1, y);
                    if (x > 0) visit(x - 1, y);
                    if (y + 1 < rows) visit(x, y + 1);
                    if (y > 4) visit(x, y - 1);
                }

                // Build local shape matrix for drawPieceSolid
                const shapeWidth = maxX - minX + 1;
                const shapeHeight = maxY - minY + 1;
                const pieceShape = Array.from({ length: shapeHeight }, () => new Array(shapeWidth).fill(0));

                for (let i = 0; i < count; i++) {
                    const x = queue[i] % cols;
                    const y = Math.floor(queue[i] / cols);
                    pieceShape[y - minY][x - minX] = 1;
                }

                // Get themed style config
                const baseStyle = this._getStyleConfig(cellType);
                let styleConfig;
                if (baseStyle) {
                    styleConfig = { ...baseStyle, effects: { ...(baseStyle.effects || {}) } };
                    if (cellColor) {
                        styleConfig.color = cellColor;
                        if (styleConfig.effects.glowColor) styleConfig.effects.glowColor = cellColor;
                        if (styleConfig.effects.outlineColor) styleConfig.effects.outlineColor = cellColor;
                    }
                } else {
                    styleConfig = {
                        color: cellColor || '#808080',
                        renderMode: 'solid',
                        effects: {
                            glowRadius: 0,
                            glowIntensity: 0,
                            glowColor: cellColor || '#808080',
                            outline: false,
                            outlineWidth: 0,
                            outlineColor: cellColor || '#808080',
                            pulse: false,
                            pulseSpeed: 0,
                            pulseAmplitude: 0,
                        },
                        rendererOverrides: {},
                    };
                }

                const offsetX = minX * blockSize;
                const offsetY = (minY - 4) * blockSize;

                // Draw component cohesively
                if (parts) {
                    parts.push({
                        shape: pieceShape, x: offsetX, y: offsetY, style: styleConfig,
                    });
                }
                drawPieceSolid(ctx, pieceShape, offsetX, offsetY, blockSize, styleConfig);
            }
        }
    }

    _drawGhostPiece(ctx, piece, pieceY, blockSize, colorCache = this._colorCache) {
        const { shape } = piece;
        if (!shape) return;

        const pieceType = piece.type || piece.shapeKey;
        const fallbackColor = this._getPieceFallbackColor(piece, pieceType);
        const color = this._getThemedColor(pieceType, fallbackColor, colorCache) || fallbackColor;
        const offsetX = Math.round(Number(piece.x) || 0) * blockSize;
        const offsetY = (Math.floor(pieceY) - 4) * blockSize;
        // Where the piece will land, a smooth shadow in its colour, no lines (board-look.js).
        drawLandingShadowCanvas(ctx, shape, offsetX, offsetY, blockSize, color);
    }

    _drawCurrentPiece(ctx, piece, blockSize, colorCache) {
        const { shape } = piece;
        if (!shape) return;

        const pieceType = piece.type || piece.shapeKey;
        const fallbackColor = this._getPieceFallbackColor(piece, pieceType);
        const styleConfig = this._buildPieceStyleConfig(pieceType, fallbackColor, colorCache);

        // Whole cells, as the repaint check counts them (_computePieceHash): an
        // interpolated y drawn as is left the piece half a cell between rows until
        // the next whole-cell change repainted it.
        const offsetX = Math.round(Number(piece.x) || 0) * blockSize;
        const offsetY = (Math.round(Number(piece.y) || 0) - 4) * blockSize;

        drawPieceSolid(ctx, shape, offsetX, offsetY, blockSize, styleConfig);
    }

    _calculateGhostY(piece, grid) {
        const start = Math.round(Number(piece.y) || 0);
        const x = Math.round(Number(piece.x) || 0);
        // An empty shape can pass every collision check, even below the
        // board. Malformed coordinates can also fail to advance on addition.
        const rows = grid?.length || 0;
        if (!Number.isSafeInteger(start) || start < -rows || start >= rows) return start;
        let ghostY = start;
        while (ghostY < rows && this._canPlacePiece(piece, grid, x, ghostY + 1)) ghostY++;
        return ghostY < rows ? ghostY : start;
    }

    _canPlacePiece(piece, grid, checkX, checkY) {
        const { shape } = piece;
        if (!shape) return false;

        const rows = grid.length || 0;
        for (let row = 0; row < shape.length; row++) {
            for (let col = 0; col < shape[row].length; col++) {
                if (!shape[row][col]) continue;

                const boardX = Math.floor(checkX + col);
                const boardY = Math.floor(checkY + row);

                if (boardX < 0 || boardX >= 10 || boardY >= rows) {
                    return false;
                }

                if (boardY >= 0) {
                    const cell = grid[boardY]?.[boardX];
                    if (cell && cell !== 0) {
                        return false;
                    }
                }
            }
        }

        return true;
    }

    /**
     * Escape HTML to prevent XSS
     */
    _escapeHtml(text) {
        const div = document.createElement('div');
        div.textContent = text || '';
        return div.innerHTML;
    }

    /**
     * Cleanup resources
     */
    destroy() {
        this.stopAnimationLoop();
        this.container?.removeEventListener?.('contextrestored', this._onCanvasRestored, { capture: true });
        this.spotlightCanvas?.removeEventListener?.('contextrestored', this._onCanvasRestored);
        this.spectatorPad?.dispose?.();
        this.spectatorPad = null;

        if (this._themeUnsub) {
            try { this._themeUnsub(); } catch (e) { /* noop */ }
            this._themeUnsub = null;
        }
        if (this._onThemeOrSettingChange && typeof window !== 'undefined') {
            window.removeEventListener('settingsChanged', this._onThemeOrSettingChange);
            this._onThemeOrSettingChange = null;
        }

        if (this.boundResize) {
            window.removeEventListener('resize', this.boundResize);
            this.boundResize = null;
        }
        if (this.resizeObserver) {
            this.resizeObserver.disconnect();
            this.resizeObserver = null;
        }
        this._releaseSpotlightLayout();

        this._boardEffects.forEach((fx) => { try { fx.destroy(); } catch (e) { /* noop */ } });
        this._boardEffects.clear();
        this._knockedOut?.clear();
        this.playerBoards.forEach(cancelDeathAnimation);
        this.playerBoards.clear();
        this.watchedPlayers = [];
        this.allPlayers = [];
        this.spotlightCanvas = null;
        this.spotlightCtx = null;
        this._spotlightScan = null;
        this.spotlightPlayerId = null;
        this.spotlightMode = false;
        this.onSpotlightChange = null;
        this._spotlightGarbage = null;
        this._spotlightGarbageSig = null;
        if (this.boundDocClick) {
            document.removeEventListener('click', this.boundDocClick);
            this.boundDocClick = null;
        }
        if (this.popup && this.boundPopupClick) {
            this.popup.removeEventListener('click', this.boundPopupClick);
            this.boundPopupClick = null;
        }
        if (this.popup && this.boundPopupWheel) {
            this.popup.removeEventListener('wheel', this.boundPopupWheel);
            this.boundPopupWheel = null;
        }
        this.selectBtn = null;
        this.autoWatchBtn = null;
        this.modeIndicator = null;
        this.popup = null;
        if (this.styleManager) {
            this.styleManager.destroy();
            this.styleManager = null;
        }
        if (this.container) {
            this.container.innerHTML = '';
        }
    }
}

/**
 * Wire the spectator's main-board spotlight DOM to a watch manager: the manager
 * renders the selected player full-size onto the spotlight canvas and reports
 * name/frags changes back here for the header + card framing.
 * No-op when the spotlight markup isn't mounted.
 * @param {OpponentWatchManager} watchManager
 * @param {{ getPlayerColor?: (id: string) => string|undefined }} [hooks]
 *   getPlayerColor resolves a roster id to its assigned colour (fallback tint).
 */
export function wireSpectatorSpotlight(watchManager, { getPlayerColor } = {}) {
    const spotlightCanvas = document.querySelector('#online-main-board .spectator-spotlight-canvas');
    if (!spotlightCanvas) return;
    // A controller's D-pad left and right walk the spotlight (spectator-pad-controls.js); the
    // manager's destroy() releases them with the match.
    const gamepadController = globalThis.window?.gamepadController;
    if (typeof gamepadController?.setPanelControls === 'function') {
        watchManager.spectatorPad?.dispose?.();
        watchManager.spectatorPad = gamepadController.setPanelControls(createSpectatorPadControls({
            isActive: () => watchManager.spotlightMode
                && !document.body?.classList?.contains('serenity-hub-open')
                && !document.querySelector('.modal.visible') && !menuCoversGame(document),
            step: (direction) => watchManager.stepSpotlight(direction),
        }));
    }
    const nameEl = document.querySelector('#online-main-board .spectator-spotlight-name');
    const fragsEl = document.querySelector('#online-main-board .spectator-spotlight-frags');
    const eyeEl = document.querySelector('#online-main-board .spectator-spotlight-eye');
    // The player card frames the whole center column. Host/peer tint it to their OWN
    // colour (_processRenderFrame ~1841); a spectator has no local player so it kept the
    // default BLUE — the other half of the "purple+blue border" the user reported. Tint
    // it to the SPOTLIGHTED player's colour to match the host/peer look.
    const playerCardEl = document.getElementById('online-player-card');
    // Pending-garbage meter for the spotlight — mirrors the main board's vertical
    // bar so the watched board reads like a real player board (the watcher missed it).
    const spotlightGarbage = document.querySelector('#online-main-board .spectator-spotlight-garbage');
    watchManager.setSpotlight(spotlightCanvas, {
        garbage: spotlightGarbage ? {
            meter: spotlightGarbage,
            fill: spotlightGarbage.querySelector('.garbage-fill'),
            segments: spotlightGarbage.querySelector('.garbage-segments'),
        } : null,
        onChange: (player) => {
            if (nameEl) nameEl.textContent = player?.name || 'Pick a board';
            if (fragsEl) fragsEl.textContent = player ? fragLabel(player.frags) : '';
            // Tint the spotlight CANVAS to the SELECTED player's colour so the watched
            // board's frame reflects who you're watching. The purple #online-board-border
            // overlay is hidden under .spectating, so the canvas border+glow is the single
            // clean frame around the board (matching the host/peer board).
            // The watched player's colour: the stylesheet draws the plate's edge and the
            // well's walls from it (keystone-online.css), as on every other board.
            const color = sanitizeCssColor(player?.color || (player?.id && getPlayerColor?.(player.id)), '#5eead4');
            applyPlayerColor(playerCardEl, color);
            applyPlayerColor(eyeEl?.closest('.spectator-spotlight'), color);
        },
    });
}
