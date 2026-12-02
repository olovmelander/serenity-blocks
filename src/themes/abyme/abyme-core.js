// @ts-check
/* eslint-disable max-classes-per-file -- the board, a scale's replay and the echo are one model */
/**
 * Abyme — three-free core: the nested-board geometry, the board the player is building
 * (rebuilt from the game's own events), and the echo that lets every scale of the world
 * replay that board a little later than the scale inside it.
 *
 * ── The world ───────────────────────────────────────────────────────────────────────
 * The world is the player's board, carved in black stone, at every scale at once. A board
 * is a well of 10 × 20 cells walled on three sides; a filled cell is a monolith one cell
 * tall. EVERY cell's face — a monolith's top or an empty cell's floor — carries a whole
 * board of its own, 1/SCALE the size, in a well of its own; and the board we look at is
 * itself carved on the face of a cell of a board SCALE times larger. It never ends in
 * either direction.
 *
 * Coordinates of one level: a cell is one unit; the board covers x 0..10, y 0..20 (y up,
 * y = 0 is the bottom row); z is height above the face the board is carved on. The board
 * a cell carries sits at CHILD_X, CHILD_Y on that cell's face, SCALE times smaller.
 *
 * ── The keystone ────────────────────────────────────────────────────────────────────
 * One cell of every board (KEY_X, KEY_Y) is always a monolith and never moves: the camera
 * falls into it for ever, so the world round the camera never shifts when the cell the
 * camera is diving into fills or clears. Every other cell is the player's.
 *
 * ── Bigger is older ─────────────────────────────────────────────────────────────────
 * The world shows several scales at once (LEVEL_SLOTS of them, from two above the camera's
 * to two below). The smallest shows the board as it is; each scale up shows it a moment
 * earlier (ECHO_DELAY) and plays its changes more slowly, so a lock lands, then lands again
 * a beat later twenty-four times larger, then again, like thunder rolling outward.
 */

export const ABYME = Object.freeze({
    /** How many times smaller a board is than the cell that carries it. */
    SCALE: 24,
    COLS: 10,
    ROWS: 20,
    /** A monolith's height, in cells. */
    BLOCK: 1.45,
    /** The well's walls: height and thickness in cells. */
    FRAME: 0.62,
    /** Inset of a monolith's side where its neighbour is another piece (the seam), in cells. */
    GAP: 0.045,
    /** Edge radius of the stone, in cells. */
    ROUND: 0.04,
    KEY_X: 3,
    KEY_Y: 2,
});

/** The board a cell carries: its lower-left corner on the cell's face, in the cell's units. */
export const CHILD_X = (1 - ABYME.COLS / ABYME.SCALE) / 2;
export const CHILD_Y = (1 - (ABYME.ROWS + 1) / ABYME.SCALE) / 2 + 1 / ABYME.SCALE;
/** How high above its cell a locked piece starts its drop, at most (in cells). */
export const FALL_HEIGHT = 3.2;
/**
 * Nothing carved on a level's face, at any depth, rises higher than this above it (a level's
 * own falling piece is traced before this bound is applied, so it may rise past it):
 * T = max(FRAME, BLOCK + max(T, BLOCK + FALL_HEIGHT) / SCALE), the second term the next scale's
 * relief or a piece falling onto it. The margin is wider than the trace's BOUND_PASS.
 */
export const RELIEF_TOP = Math.max(
    ABYME.FRAME,
    (ABYME.BLOCK * ABYME.SCALE) / (ABYME.SCALE - 1),
    ABYME.BLOCK + (ABYME.BLOCK + FALL_HEIGHT) / ABYME.SCALE,
) + 0.02;

/** Scales held at once: two above the camera's, the camera's, two below. */
export const LEVEL_SLOTS = 5;
/** The slot of the scale the camera is in (the anchor). */
export const ANCHOR_SLOT = 2;
/**
 * Scales traced as geometry: all of them (the finest only near the camera, where its cells are
 * still wider than a pixel or two), so nothing changes when the camera passes into the next
 * scale and every slot moves over. The finest scale's own faces are engraved with itself.
 */
export const GEOMETRY_SLOTS = LEVEL_SLOTS;

/** Piece codes in the board texture (0 is an empty cell). */
export const PIECE_CODE = Object.freeze({
    I: 1, O: 2, T: 3, S: 4, Z: 5, J: 6, L: 7, GARBAGE: 8, KEY: 9,
});
export const CODE_COUNT = 10;

const HIDDEN_ROWS = 4;
const TOTAL_ROWS = ABYME.ROWS + HIDDEN_ROWS;

/** Seconds between one scale's replay and the next larger one's. */
export const ECHO_DELAY = 0.42;
/** How much slower each larger scale plays a change. */
export const ECHO_SLOW = 1.7;
/** Seconds the smallest scale takes to drop a locked piece, and to clear rows. */
export const LOCK_SECONDS = 0.3;
export const CLEAR_SECONDS = 0.62;
/**
 * Under a backlog a scale's change in flight hurries to its end within this (seconds, times the
 * square root of the scale's slowness: a giant still moves like one), and past MAX_BACKLOG
 * waiting changes it lands at once.
 */
export const HURRY_SECONDS = 0.11;
const MAX_BACKLOG = 5;
/** Share of a clear spent sinking the cleared rows before the rows above slide down. */
export const CLEAR_SINK = 0.42;
/** Seconds the smallest scale takes over each kind of change (a reset is the slowest). */
const CHANGE_SECONDS = Object.freeze({
    lock: LOCK_SECONDS, clear: CLEAR_SECONDS, reset: CLEAR_SECONDS * 1.4, rise: CLEAR_SECONDS * 2.2,
});

const clamp = (value, low, high) => Math.max(low, Math.min(high, value));

/** mulberry32: a small, exact, seedable generator (the same on every platform). */
export function mulberry32(seed) {
    let state = seed >>> 0;
    return function random() {
        state = (state + 0x6d2b79f5) | 0;
        let t = Math.imul(state ^ (state >>> 15), 1 | state);
        t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

export const smooth = (x) => {
    const t = clamp(x, 0, 1);
    return t * t * (3 - 2 * t);
};

/** Frame-rate independent exponential approach. */
export function approach(value, target, dt, rate) {
    return target + (value - target) * Math.exp(-Math.max(0, rate) * Math.max(0, dt));
}

// ── The dive ─────────────────────────────────────────────────────────────────────

/** Where a level's keystone board sits in the level's own units (its child's origin). */
export const KEY_ORIGIN = Object.freeze([ABYME.KEY_X + CHILD_X, ABYME.KEY_Y + CHILD_Y, ABYME.BLOCK]);

/**
 * The point the camera falls toward for ever: the fixed point of the map that takes a board
 * onto the keystone's own board (p → KEY_ORIGIN + p / SCALE).
 */
export const DIVE_POINT = Object.freeze(KEY_ORIGIN.map((v) => (v * ABYME.SCALE) / (ABYME.SCALE - 1)));

/**
 * A pose of the camera `phase` levels into the dive, in the anchor's units: the rest pose
 * scaled toward the dive point. At phase 1 it is the rest pose of the board one level down.
 * @param {number[]} rest [x, y, z]
 * @param {number} phase
 * @param {number[]} [out]
 */
export function divePose(rest, phase, out = [0, 0, 0]) {
    const k = ABYME.SCALE ** -phase;
    for (let i = 0; i < 3; i += 1) out[i] = DIVE_POINT[i] + (rest[i] - DIVE_POINT[i]) * k;
    return out;
}

/**
 * Level 0 (the top slot) coordinates of the anchor's origin: a point p of the anchor is
 * p / SCALE^2 + TOP_OFFSET there. The keystone is always a full monolith, so this never moves.
 */
export const TOP_OFFSET = Object.freeze(KEY_ORIGIN.map((v) => v / ABYME.SCALE + v));

// ── Pieces ───────────────────────────────────────────────────────────────────────

const SHAPE_CODES = new Map([
    ['I', PIECE_CODE.I], ['O', PIECE_CODE.O], ['T', PIECE_CODE.T], ['S', PIECE_CODE.S],
    ['Z', PIECE_CODE.Z], ['J', PIECE_CODE.J], ['L', PIECE_CODE.L],
]);

/** The piece's code from its type or shape key; a shape we cannot name reads as its cell count. */
export function pieceCodeOf(piece) {
    const key = String(piece?.type ?? piece?.shapeKey ?? piece?.name ?? '').trim().toUpperCase();
    if (SHAPE_CODES.has(key)) return SHAPE_CODES.get(key);
    if (SHAPE_CODES.has(key.charAt(0))) return SHAPE_CODES.get(key.charAt(0));
    return PIECE_CODE.GARBAGE;
}

/**
 * The cells a locked piece covers, as [column, absolute row] (rows count down from the top
 * of the hidden rows, as the game's do). Empty when the payload has no usable shape.
 * @param {any} piece
 * @returns {Array<[number, number]>}
 */
export function lockedCells(piece) {
    /** @type {Array<[number, number]>} */
    const cells = [];
    if (!piece || !Number.isFinite(piece.x) || !Number.isFinite(piece.y) || !Array.isArray(piece.shape)) return cells;
    for (let row = 0; row < Math.min(piece.shape.length, 8); row += 1) {
        const line = piece.shape[row];
        if (!Array.isArray(line)) continue;
        for (let column = 0; column < Math.min(line.length, 8); column += 1) {
            if (!line[column] || cells.length >= 8) continue;
            cells.push([Math.round(piece.x + column), Math.round(piece.y + row)]);
        }
    }
    return cells;
}

// ── The board ────────────────────────────────────────────────────────────────────

/**
 * A board state: a code and a piece id per cell, rows bottom-up (index = y * COLS + x).
 * @typedef {{ codes: Uint8Array, ids: Uint16Array }} BoardState
 */

export function emptyState() {
    return { codes: new Uint8Array(ABYME.COLS * ABYME.ROWS), ids: new Uint16Array(ABYME.COLS * ABYME.ROWS) };
}

/** @param {BoardState} state */
export function copyState(state) {
    return { codes: state.codes.slice(), ids: state.ids.slice() };
}

/**
 * The stack an old, finished game left: what the world shows before the player has locked a
 * piece (menus, boot, meditation). Ragged columns with a few holes, never a full row.
 */
export function ancientState(seed = 7) {
    const random = mulberry32(seed);
    const state = emptyState();
    let id = 1;
    const heights = [];
    for (let x = 0; x < ABYME.COLS; x += 1) {
        const ridge = 4 + Math.sin(x * 0.9 + seed) * 2.2 + random() * 4;
        heights.push(Math.max(1, Math.round(ridge)));
    }
    heights[ABYME.COLS - 1] = 1; // the well a player keeps open
    // Fill each column with pieces of two to four cells, stacked, each its own id.
    for (let x = 0; x < ABYME.COLS; x += 1) {
        let y = 0;
        while (y < heights[x]) {
            const run = Math.min(heights[x] - y, 1 + Math.floor(random() * 3));
            const code = 1 + Math.floor(random() * 7);
            for (let k = 0; k < run; k += 1) {
                if (random() < 0.08 && y > 0) { y += 1; continue; } // an old hole
                const i = (y) * ABYME.COLS + x;
                state.codes[i] = code;
                state.ids[i] = id;
                y += 1;
            }
            id += 1;
        }
    }
    // Merge some horizontal neighbours into one piece so the old pieces read as shapes.
    for (let y = 0; y < ABYME.ROWS; y += 1) {
        for (let x = 0; x < ABYME.COLS - 1; x += 1) {
            const a = y * ABYME.COLS + x;
            if (state.codes[a] && state.codes[a + 1] && random() < 0.35) {
                const from = state.ids[a + 1];
                const to = state.ids[a];
                for (let k = 0; k < state.ids.length; k += 1) {
                    if (state.ids[k] === from) { state.ids[k] = to; state.codes[k] = state.codes[a]; }
                }
            }
        }
    }
    // Never a full row.
    for (let y = 0; y < ABYME.ROWS; y += 1) {
        let full = true;
        for (let x = 0; x < ABYME.COLS; x += 1) if (!state.codes[y * ABYME.COLS + x]) full = false;
        if (full) {
            const x = 1 + ((y * 7 + seed) % (ABYME.COLS - 2));
            state.codes[y * ABYME.COLS + x] = 0;
            state.ids[y * ABYME.COLS + x] = 0;
        }
    }
    return state;
}

/**
 * The player's board, rebuilt from PIECE_LOCK and LINE_CLEAR. The game never tells a theme
 * its board, so this is what the events imply: garbage rows and a scrolling tower are not
 * seen, and a lock that lands on a cell this model thinks full simply overwrites it.
 */
export class AbymeBoard {
    constructor() {
        /** Rows top-down, hidden rows first, as the game counts them. */
        this.codes = new Uint8Array(ABYME.COLS * TOTAL_ROWS);
        this.ids = new Uint16Array(ABYME.COLS * TOTAL_ROWS);
        this.nextId = 1;
    }

    reset() {
        this.codes.fill(0);
        this.ids.fill(0);
        this.nextId = 1;
    }

    /** @param {BoardState} state */
    load(state) {
        this.reset();
        for (let y = 0; y < ABYME.ROWS; y += 1) {
            for (let x = 0; x < ABYME.COLS; x += 1) {
                const from = y * ABYME.COLS + x;
                const to = (TOTAL_ROWS - 1 - y) * ABYME.COLS + x;
                this.codes[to] = state.codes[from];
                this.ids[to] = state.ids[from];
                this.nextId = Math.max(this.nextId, state.ids[from] + 1);
            }
        }
    }

    /**
     * Place a locked piece. Returns its visible cells as [x, y] (y bottom-up; a cell above the
     * visible rows keeps its y >= ROWS) and the piece's id.
     * @param {Array<[number, number]>} cells [column, absolute row]
     * @param {number} code
     */
    lock(cells, code) {
        const id = this.nextId;
        this.nextId = this.nextId >= 65000 ? 1 : this.nextId + 1;
        const placed = [];
        for (const [column, row] of cells) {
            if (column < 0 || column >= ABYME.COLS) continue;
            const r = clamp(row, 0, TOTAL_ROWS - 1);
            const i = r * ABYME.COLS + column;
            this.codes[i] = code;
            this.ids[i] = id;
            placed.push([column, TOTAL_ROWS - 1 - r]);
        }
        return { cells: placed, id };
    }

    /**
     * Remove whole rows (absolute rows, as LINE_CLEAR names them) and let the rows above fall.
     * Returns the cleared rows as visible y (bottom-up), ascending.
     * @param {number[]} rows
     */
    clear(rows) {
        const absolute = [...new Set(rows.filter(Number.isFinite).map((r) => clamp(Math.round(r), 0, TOTAL_ROWS - 1)))]
            .sort((a, b) => b - a);
        if (absolute.length === 0) return [];
        const keepCodes = [];
        const keepIds = [];
        for (let r = TOTAL_ROWS - 1; r >= 0; r -= 1) {
            if (absolute.includes(r)) continue;
            keepCodes.push(this.codes.slice(r * ABYME.COLS, (r + 1) * ABYME.COLS));
            keepIds.push(this.ids.slice(r * ABYME.COLS, (r + 1) * ABYME.COLS));
        }
        this.codes.fill(0);
        this.ids.fill(0);
        keepCodes.forEach((line, k) => {
            const r = TOTAL_ROWS - 1 - k;
            this.codes.set(line, r * ABYME.COLS);
            this.ids.set(keepIds[k], r * ABYME.COLS);
        });
        return absolute.map((r) => TOTAL_ROWS - 1 - r).sort((a, b) => a - b);
    }

    /** The visible rows as a board state (bottom-up). */
    snapshot() {
        const state = emptyState();
        for (let y = 0; y < ABYME.ROWS; y += 1) {
            const r = TOTAL_ROWS - 1 - y;
            state.codes.set(this.codes.subarray(r * ABYME.COLS, (r + 1) * ABYME.COLS), y * ABYME.COLS);
            state.ids.set(this.ids.subarray(r * ABYME.COLS, (r + 1) * ABYME.COLS), y * ABYME.COLS);
        }
        return state;
    }

    /** The tallest column, in rows (0 = empty). */
    height() {
        for (let r = 0; r < TOTAL_ROWS; r += 1) {
            for (let x = 0; x < ABYME.COLS; x += 1) if (this.codes[r * ABYME.COLS + x]) return TOTAL_ROWS - r;
        }
        return 0;
    }
}

/** The tallest column of a state, in rows. */
export function stateHeight(state) {
    for (let y = ABYME.ROWS - 1; y >= 0; y -= 1) {
        for (let x = 0; x < ABYME.COLS; x += 1) if (state.codes[y * ABYME.COLS + x]) return y + 1;
    }
    return 0;
}

/**
 * Write a state into one slot of the board texture: R the code, G which sides are the same
 * piece (1 left, 2 right, 4 down, 8 up), B a byte of the id (for a stone's own tone), A 0.
 * The keystone is always a monolith of its own.
 * @param {BoardState} state
 * @param {Uint8Array} bytes the whole texture (COLS × ROWS·LEVEL_SLOTS, RGBA8)
 * @param {number} slot
 */
export function encodeState(state, bytes, slot) {
    const { COLS, ROWS } = ABYME;
    const base = slot * ROWS * COLS;
    const keyIndex = ABYME.KEY_Y * COLS + ABYME.KEY_X;
    for (let y = 0; y < ROWS; y += 1) {
        for (let x = 0; x < COLS; x += 1) {
            const i = y * COLS + x;
            const o = (base + i) * 4;
            if (i === keyIndex) {
                bytes[o] = PIECE_CODE.KEY;
                bytes[o + 1] = 0;
                bytes[o + 2] = 77;
                bytes[o + 3] = 0;
                continue;
            }
            const code = state.codes[i];
            const id = state.ids[i];
            let mask = 0;
            if (code) {
                const same = (j) => j !== keyIndex && state.codes[j] !== 0 && state.ids[j] === id;
                if (x > 0 && same(i - 1)) mask |= 1;
                if (x < COLS - 1 && same(i + 1)) mask |= 2;
                if (y > 0 && same(i - COLS)) mask |= 4;
                if (y < ROWS - 1 && same(i + COLS)) mask |= 8;
            }
            bytes[o] = code;
            bytes[o + 1] = mask;
            bytes[o + 2] = code ? (Math.imul(id, 2654435761) >>> 24) & 255 : 0;
            bytes[o + 3] = 0;
        }
    }
}

/**
 * Which sides of each of a falling piece's cells it shares with itself (the same mask as the
 * texture's G channel), so the piece falls as one fused shape.
 * @param {Array<[number, number]>} cells
 */
export function fallingMasks(cells) {
    const has = (x, y) => cells.some(([cx, cy]) => cx === x && cy === y);
    return cells.map(([x, y]) => (has(x - 1, y) ? 1 : 0) | (has(x + 1, y) ? 2 : 0)
        | (has(x, y - 1) ? 4 : 0) | (has(x, y + 1) ? 8 : 0));
}

// ── The echo ─────────────────────────────────────────────────────────────────────

/**
 * Seconds a scale lags the present. `rel` is the slot's offset from the anchor minus the dive
 * phase, so it slides smoothly as the camera falls in (a scale that grows round the camera
 * grows older with it, never younger: the lag's rate is ECHO_DELAY × the dive's rate, < 1).
 */
export function echoDelay(rel) {
    return ECHO_DELAY * clamp(1.5 - rel, 0, 5);
}

/** How much longer than the smallest scale's a change takes at a scale. */
export function echoSlowness(rel) {
    return ECHO_SLOW ** clamp(1.5 - rel, 0, 5);
}

/**
 * One history entry: the board after a change, and what changed.
 * @typedef {{ time: number, kind: 'lock'|'clear'|'reset'|'rise', state: BoardState,
 *   cells?: Array<[number, number]>, masks?: number[], code?: number, id?: number,
 *   rows?: number[], drop?: number, quiet?: boolean, box?: number[]|null }} EchoEntry
 */

/**
 * One scale's replay of the history: the state it shows, and the change it is playing.
 */
class EchoSlot {
    constructor(state) {
        /** @type {BoardState} */
        this.shown = state;
        /** @type {EchoEntry|null} */
        this.active = null;
        this.start = 0;
        this.duration = 1;
        this.progress = 0;
        /** Index of the next history entry this scale has not taken up. */
        this.cursor = 0;
        this.lastEnd = -Infinity;
        /** Bumped whenever `shown` changes: the texture is rewritten then. */
        this.version = 0;
        /** Seconds since the last change landed here, and its kind (drives the stone's glow). */
        this.landedAt = -Infinity;
        this.landedKind = '';
        this.landedId = 0;
        this.landedCode = 0;
        /**
         * The last few locks that landed here, newest first: each still flares on its own stones
         * and sends its ring of light over the board, so a new landing never cuts the last one's.
         * @type {Array<{ id: number, at: number, x: number, y: number, power: number }>}
         */
        this.landings = [];
        /** The scale's own clock (the world's, less its lag). */
        this.clock = 0;
    }
}

/** Landings a scale keeps alight at once (the trace's LANDING_ROWS). */
export const LANDINGS_KEPT = 4;

/**
 * The history of the board and every scale's replay of it. Times are the world's clock.
 */
export class AbymeEcho {
    /** @param {BoardState} initial */
    constructor(initial) {
        /** @type {EchoEntry[]} */
        this.history = [];
        /** Entries dropped off the front of `history` (cursors are absolute). */
        this.dropped = 0;
        /** @type {BoardState} */
        this.present = copyState(initial);
        this.slots = Array.from({ length: LEVEL_SLOTS }, () => new EchoSlot(copyState(initial)));
    }

    reset(initial) {
        this.history.length = 0;
        this.dropped = 0;
        this.present = copyState(initial);
        for (let i = 0; i < LEVEL_SLOTS; i += 1) this.slots[i] = new EchoSlot(copyState(initial));
    }

    /** @param {EchoEntry} entry */
    push(entry) {
        this.history.push(entry);
        this.present = entry.state;
        // Keep a few seconds: no scale lags more than echoDelay(-3) plus its slowest change.
        const keep = 128;
        if (this.history.length > keep) {
            const cut = this.history.length - keep;
            this.history.splice(0, cut);
            this.dropped += cut;
        }
    }

    /**
     * The camera fell one scale in (+1) or climbed one out (-1): every slot moves over. The
     * new smallest scale starts at the present; the new largest copies its neighbour.
     */
    shift(direction) {
        if (direction > 0) {
            this.slots.shift();
            const fresh = new EchoSlot(copyState(this.present));
            fresh.cursor = this.dropped + this.history.length;
            fresh.version = 1;
            this.slots.push(fresh);
        } else if (direction < 0) {
            this.slots.pop();
            const top = this.slots[0];
            const copy = new EchoSlot(copyState(top.shown));
            copy.cursor = top.cursor;
            copy.version = 1;
            this.slots.unshift(copy);
        }
    }

    /**
     * Advance every scale to its own clock.
     * @param {number} time the world's clock
     * @param {number} phase the dive's phase in the current anchor, 0..1
     */
    update(time, phase) {
        // Fast play (a burst of hard drops and clears) eases the giants' slow motion: past a
        // change or two a second they play quicker, so they keep up rather than skip ahead.
        const ease = 1 / (1 + Math.max(0, this.busyness(time) - 1.5) * 0.45);
        for (let i = 0; i < LEVEL_SLOTS; i += 1) {
            const rel = i - ANCHOR_SLOT - phase;
            this.advance(this.slots[i], time - echoDelay(rel), echoSlowness(rel) ** ease);
        }
    }

    /** Changes a second over the last few seconds. */
    busyness(time) {
        const span = 3;
        let count = 0;
        for (let k = this.history.length - 1; k >= 0 && this.history[k].time >= time - span; k -= 1) count += 1;
        return count / span;
    }

    /** @param {EchoSlot} slot */
    advance(slot, clock, slowness) {
        const end = this.dropped + this.history.length;
        if (slot.cursor < this.dropped) slot.cursor = this.dropped;
        const hurry = HURRY_SECONDS * Math.sqrt(slowness);
        for (let guard = 0; guard < 64; guard += 1) {
            if (slot.active) {
                if (clock >= slot.start + slot.duration) {
                    this.commit(slot, clock);
                    continue;
                }
                const waiting = this.waiting(slot, clock, end);
                if (waiting === 0) break;
                // Far behind (a burst of hard drops reaching a slow giant): land at once.
                if (waiting > MAX_BACKLOG) {
                    this.commit(slot, clock);
                    continue;
                }
                // Otherwise the change in flight hurries to its end (its progress carries on, it
                // is never cut), and what waits plays quicker after it. A clear that only waits
                // for its own lock to land is no backlog: the lock falls in its own time.
                const next = this.history[slot.cursor - this.dropped];
                const chained = waiting === 1 && next.kind === 'clear' && slot.active.kind === 'lock'
                    && next.time - slot.active.time < 1e-3;
                if (!chained) this.hurry(slot, clock, hurry);
                break;
            }
            if (slot.cursor >= end) break;
            const entry = this.history[slot.cursor - this.dropped];
            if (entry.time > clock) break;
            slot.cursor += 1;
            const seconds = CHANGE_SECONDS[entry.kind] ?? CLEAR_SECONDS;
            slot.active = entry;
            // A rising board is shown at once and grows out of the faces (the trace scales it).
            if (entry.kind === 'rise') {
                slot.shown = entry.state;
                slot.version += 1;
            }
            slot.start = Math.max(entry.time, slot.lastEnd);
            // With more already waiting, this one plays quicker, never quicker than a hurry.
            const behind = this.waiting(slot, clock, end);
            slot.duration = Math.max(Math.min(hurry, seconds * slowness), (seconds * slowness) / (1 + behind * 1.5));
            slot.lastEnd = slot.start + slot.duration;
        }
        slot.progress = slot.active ? clamp((clock - slot.start) / slot.duration, 0, 1) : 0;
        slot.clock = clock;
    }

    /** History entries due by `clock` this scale has not taken up yet. */
    waiting(slot, clock, end) {
        let count = 0;
        for (let k = slot.cursor; k < end && this.history[k - this.dropped].time <= clock; k += 1) count += 1;
        return count;
    }

    /**
     * Finish the change in flight within `seconds` from now: its progress so far is kept and the
     * rest plays faster, so a hurried drop still lands rather than vanishing.
     * @param {EchoSlot} slot
     */
    hurry(slot, clock, seconds) {
        const p = clamp((clock - slot.start) / slot.duration, 0, 0.999);
        const left = (1 - p) * slot.duration;
        if (left <= seconds) return;
        slot.duration = seconds / (1 - p);
        slot.start = clock - p * slot.duration;
        slot.lastEnd = slot.start + slot.duration;
    }

    /** @param {EchoSlot} slot */
    commit(slot, clock) {
        const entry = slot.active;
        if (!entry) return;
        slot.shown = entry.state;
        slot.version += 1;
        slot.landedAt = Math.min(clock, slot.start + slot.duration);
        slot.landedKind = entry.quiet ? 'quiet' : entry.kind;
        slot.landedId = entry.id ?? 0;
        slot.landedCode = entry.code ?? 0;
        if (entry.kind === 'lock' && !entry.quiet && entry.box) {
            // Where it landed (its cells' centre) and how hard (the height it fell from).
            slot.landings.unshift({
                id: entry.id ?? 0,
                at: slot.landedAt,
                x: (entry.box[0] + entry.box[2] + 1) / 2,
                y: (entry.box[1] + entry.box[3] + 1) / 2,
                power: clamp(0.4 + ((entry.drop ?? 0) / FALL_HEIGHT) * 0.6, 0, 1),
            });
            if (slot.landings.length > LANDINGS_KEPT) slot.landings.length = LANDINGS_KEPT;
        }
        slot.active = null;
        // A change skipped ahead of its end hands the clock straight to the next one.
        slot.lastEnd = Math.min(slot.lastEnd, clock);
    }
}
