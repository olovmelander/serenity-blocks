// @ts-check
/**
 * AbymeDirector — gameplay in, the board at every scale out.
 *
 *   hard drop      the distance is kept for the lock that follows it in the same tick
 *   lock           the piece is carved into the board (world.lock), and the scales replay it
 *   level          the world's mood moves one step (world.setLevel)
 *   line clear     the rows sink out of the board (world.clear); four lines plunge the camera
 *                  one whole scale deeper (world.plunge)
 *   T-spin, B2B    fold into the clear they crown
 *   perfect clear  a later frame on its own: every scale floods with light (world.perfect)
 *   true combo     the seams burn hotter as the chain climbs (world.combo; 0 = it broke)
 *   meditation     a tap is a breath of light from where it landed (world.pulse)
 *
 * Plain numbers: no three, no DOM, no timers. Bus handlers only STAGE what happened, in the
 * order it happened; `flush(world)`, called once per frame by the theme before the world
 * updates, delivers it in that order, so a lock is always carved before the clear it made and
 * a wave after the wave before it.
 *
 * The game never tells a theme its board, so the world rebuilds it from PIECE_LOCK and
 * LINE_CLEAR (abyme-core.js AbymeBoard). That needs the standard well: 10 columns, the 20
 * visible rows and the 4 hidden ones above them. Where the game plays another board the model
 * cannot place a cell, and the run turns light-only until the next one begins (`reset()`):
 * Infinity's tall scrolling tower (its locks and clears carry `viewportOrigin` and absolute
 * rows in the hundreds), and an Odyssey orb with a taller well (rows past the 24 the model
 * holds). Light-only means a lock places nothing and a clear lights the world without
 * removing rows; a four-line clear still plunges.
 *
 * Local multiplayer reports four boards (`player` 1-4) and the world carves one: the first
 * player to lock after a reset owns it, and the others' clears are light only. Each player
 * keeps a true combo of their own (ComboTracker; the COMBO bus event is cascade depth,
 * ADR-0011) and the world burns at the hottest chain on screen.
 */
import { ComboTracker } from '../../core/combo-tracker.js';
import { readLockViewportOrigin } from '../../events/lock-origin.js';
import { ABYME, lockedCells, pieceCodeOf } from './abyme-core.js';

/** Slot 0 is the lone board (single player, online, Odyssey); 1-4 are local-multiplayer boards. */
export const PLAYER_SLOTS = 5;
/** Events staged between two frames, at most; past this an event is dropped and counted. */
export const QUEUE_LIMIT = 64;
/** Rows the board model holds: the visible rows and the four hidden ones above them. */
export const MODEL_ROWS = ABYME.ROWS + 4;
/** The longest hard drop the world is told of (rows); the board is 24 tall. */
const MAX_DROP = MODEL_ROWS;
/** A wave clears at most this many rows the world is told of. */
const MAX_CLEAR_ROWS = MODEL_ROWS;
const MEDITATION_SOURCE = 'serenity-interaction';
const INFINITY_SOURCE = 'infinity';

const finite = (value, fallback = 0) => (Number.isFinite(value) ? Number(value) : fallback);
const clamp = (value, low, high) => Math.max(low, Math.min(high, value));

/** The board slot a payload belongs to: its local-multiplayer player, else the lone board. */
function slotOf(payload) {
    const player = Number(payload?.player);
    return Number.isInteger(player) && player >= 1 && player < PLAYER_SLOTS ? player : 0;
}

/** A meditation tap's screen point (CSS px), or null. */
function tapPosition(payload) {
    const position = payload?.position;
    if (!position || !Number.isFinite(position.x) || !Number.isFinite(position.y)) return null;
    return position;
}

/** A payload from a board the model cannot place: Infinity's tower (or an Infinity-type orb). */
function fromScrollingBoard(payload) {
    return payload?.source === INFINITY_SOURCE || readLockViewportOrigin(payload) !== null;
}

/**
 * @typedef {{ kind: string, slot: number, cells: Array<[number, number]>|null, code: number,
 *   drop: number, quiet: boolean, level: number, silent: boolean, rows: number[], lines: number,
 *   cascade: number, tspin: boolean, b2b: boolean, synthetic: boolean, x: number, y: number,
 *   strength: number }} StagedEvent
 */

/** @returns {StagedEvent} */
function idleEvent() {
    return {
        kind: '',
        slot: 0,
        cells: null,
        code: 0,
        drop: 0,
        quiet: false,
        level: 1,
        silent: false,
        rows: [],
        lines: 0,
        cascade: 1,
        tspin: false,
        b2b: false,
        synthetic: false,
        x: 0,
        y: 0,
        strength: 0,
    };
}

function makePlayer() {
    return {
        tracker: new ComboTracker(),
        /** The chain the world was last told of for this board (0 = none). */
        told: 0,
        /** A hard drop staged for this board's next lock (rows), or -1. */
        drop: -1,
        /** Cascade depth (COMBO) held for this board's next clear in the frame. */
        stash: 0,
        /** This frame: a lock, and a real clear, were staged for this board. */
        locked: false,
        cleared: false,
    };
}

export class AbymeDirector {
    constructor() {
        this.players = Array.from({ length: PLAYER_SLOTS }, makePlayer);
        /** @type {StagedEvent[]} */
        this.queue = Array.from({ length: QUEUE_LIMIT }, idleEvent);
        this.count = 0;
        this.droppedEvents = 0;
        /** The chain the world was last told of (the hottest board's). */
        this.reported = 0;
        /** The viewport (CSS px) a meditation tap is measured against. */
        this.viewportWidth = 0;
        this.viewportHeight = 0;
        this.owner = -1;
        this.mapped = true;
        this.level = 1;
    }

    /** The viewport size (CSS px) meditation taps are normalised by. */
    setViewport(width, height) {
        if (Number.isFinite(width) && width > 0) this.viewportWidth = width;
        if (Number.isFinite(height) && height > 0) this.viewportHeight = height;
    }

    /** @returns {StagedEvent|null} the next free queue entry, or null when the frame is full */
    stage(kind, slot) {
        if (this.count >= QUEUE_LIMIT) {
            this.droppedEvents += 1;
            return null;
        }
        const entry = this.queue[this.count];
        this.count += 1;
        Object.assign(entry, idleEvent(), { kind, slot });
        return entry;
    }

    /** The last clear staged this frame for a board, which a T-spin or a back-to-back crowns. */
    lastClear(slot) {
        for (let i = this.count - 1; i >= 0; i -= 1) {
            const entry = this.queue[i];
            if (entry.kind === 'clear' && entry.slot === slot) return entry;
        }
        return null;
    }

    /** Whether this board's events may change the board the world carves. */
    carves(slot) {
        if (this.owner < 0) this.owner = slot;
        return this.mapped && this.owner === slot;
    }

    // ── Bus handlers: stage only ────────────────────────────────────────────────

    /** Fires just before the PIECE_LOCK of the same piece; its `piece` is pooled (never kept). */
    onHardDrop(payload) {
        const player = this.players[slotOf(payload)];
        if (fromScrollingBoard(payload)) this.mapped = false;
        player.drop = clamp(finite(payload?.distance), 0, MAX_DROP);
    }

    /**
     * @param {any} payload canonical PIECE_LOCK payload
     * @param {boolean} [visible] false (pieceLockRipple off) still carves the piece, quietly
     */
    onPieceLock(payload, visible = true) {
        const slot = slotOf(payload);
        const player = this.players[slot];
        // The lock before this one cleared nothing: the chain the world knows of is over.
        if (player.tracker.notePieceLocked() === 0 && player.told > 0) this.stage('break', slot);
        player.locked = true;
        const drop = player.drop > 0 ? player.drop : 0;
        player.drop = -1;
        if (fromScrollingBoard(payload)) this.mapped = false;
        const piece = payload?.piece;
        const cells = lockedCells(piece);
        if (cells.length === 0) return;
        if (cells.some(([column, row]) => column < 0 || column >= ABYME.COLS || row >= MODEL_ROWS)) {
            this.mapped = false;
        }
        if (!this.carves(slot)) return;
        const entry = this.stage('lock', slot);
        if (!entry) return;
        entry.cells = cells;
        entry.code = pieceCodeOf(piece);
        entry.quiet = visible === false;
        entry.drop = entry.quiet ? 0 : drop;
    }

    onLineClear(payload) {
        const slot = slotOf(payload);
        const rawRows = Array.isArray(payload?.clearedRows) ? payload.clearedRows : [];
        const lines = clamp(Math.trunc(finite(payload?.lineCount, rawRows.length || 1)), 1, 4);
        const tap = payload?.source === MEDITATION_SOURCE ? tapPosition(payload) : null;
        if (tap) {
            // Meditation: no board, no lock, no chain; a breath of light from where it landed.
            const entry = this.stage('pulse', slot);
            if (!entry) return;
            entry.x = tap.x;
            entry.y = tap.y;
            entry.strength = lines;
            return;
        }
        const player = this.players[slot];
        // A clear that names its own combo (Odyssey's victory lap, its goal flourish) has no lock
        // behind it: it is light, and neither a wave nor a link of any chain.
        const synthetic = Number.isFinite(payload?.comboCount);
        if (!synthetic) {
            player.tracker.noteLineClear();
            player.cleared = true;
        }
        const named = Math.trunc(finite(payload?.cascadeCount, 1));
        const cascade = clamp(Math.max(named, synthetic ? 1 : player.stash), 1, 64);
        player.stash = 0;
        if (fromScrollingBoard(payload)) this.mapped = false;
        const rows = [];
        for (const row of rawRows) {
            if (!Number.isFinite(row)) continue;
            if (row < 0 || row >= MODEL_ROWS) this.mapped = false;
            if (rows.length < MAX_CLEAR_ROWS) rows.push(Math.round(row));
        }
        const carved = !synthetic && rows.length > 0 && this.carves(slot);
        const entry = this.stage('clear', slot);
        if (!entry) return;
        if (carved) entry.rows.push(...rows);
        entry.lines = lines;
        entry.cascade = cascade;
        entry.synthetic = synthetic;
    }

    /**
     * The bus COMBO event is cascade DEPTH (>= 2), fired just before its wave's LINE_CLEAR: held
     * for that clear. Meditation's click combo carries `position` and its clear already pulsed;
     * the one after an Odyssey flourish names that flourish's combo, not a depth.
     */
    onCascade(payload) {
        if (tapPosition(payload)) return;
        const depth = Math.trunc(finite(payload?.comboCount));
        if (!(depth >= 2)) return;
        const slot = slotOf(payload);
        const after = this.lastClear(slot);
        if (after?.synthetic) return;
        const player = this.players[slot];
        player.stash = Math.max(player.stash, Math.min(depth, 64));
    }

    /** Fires after the wave's LINE_CLEAR, in the same tick: it crowns that clear. */
    onTSpin(payload) {
        const clear = this.lastClear(slotOf(payload));
        if (clear) clear.tspin = true;
    }

    /** A second difficult clear in a row; `active: false` is not one. */
    onBackToBack(payload) {
        if (payload?.active === false) return;
        const clear = this.lastClear(slotOf(payload));
        if (clear) clear.b2b = true;
    }

    /** Settles after the clear's last wave, in a frame of its own. */
    onPerfectClear(payload) {
        this.stage('perfect', slotOf(payload));
    }

    /**
     * @param {any} payload canonical LEVEL_UP payload
     * @param {boolean} [quiet] true moves the mood without the event's light (reactions off)
     */
    onLevelUp(payload, quiet = false) {
        const asked = Math.round(finite(payload?.level, this.level + 1));
        this.level = Math.max(1, asked);
        const entry = this.stage('level', slotOf(payload));
        if (!entry) return;
        entry.level = this.level;
        entry.silent = quiet === true;
    }

    // ── Delivery ────────────────────────────────────────────────────────────────

    /**
     * Deliver everything staged since the last frame, in the order it happened. Staged events
     * are delivered once: a world call that throws does not bring them back next frame.
     */
    flush(world) {
        try {
            for (let i = 0; i < this.count; i += 1) {
                if (world) this.deliver(this.queue[i], world);
            }
            if (world) this.settleCombo(world);
        } finally {
            this.count = 0;
            for (const player of this.players) {
                player.locked = false;
                player.cleared = false;
                player.stash = 0;
            }
        }
    }

    /** @param {StagedEvent} entry */
    deliver(entry, world) {
        switch (entry.kind) {
        case 'lock':
            world.lock(entry.cells, entry.code, { drop: entry.drop, quiet: entry.quiet });
            break;
        case 'level':
            world.setLevel(entry.level, { silent: entry.silent });
            break;
        case 'clear':
            world.clear(entry.rows, {
                lines: entry.lines, tspin: entry.tspin, b2b: entry.b2b, cascade: entry.cascade,
            });
            if (entry.lines >= 4) world.plunge(1);
            break;
        case 'perfect':
            world.perfect();
            break;
        case 'pulse': {
            const width = this.viewportWidth;
            const height = this.viewportHeight;
            const x = width > 0 ? clamp(entry.x / width, 0, 1) : 0.5;
            const y = height > 0 ? clamp(entry.y / height, 0, 1) : 0.5;
            world.pulse(x, y, entry.strength);
            break;
        }
        case 'break':
            // The chain broke between two locks of this frame: say so before anything newer.
            this.players[entry.slot].told = 0;
            this.report(world);
            break;
        default:
            break;
        }
    }

    /**
     * After the frame's events: a lock with no clear in its own tick broke its board's chain, so
     * the world hears of the break on the breaking lock rather than one lock late; a clear
     * carries its board's chain up. A clear reaches the world before the combo it raised.
     */
    settleCombo(world) {
        for (const player of this.players) {
            if (player.cleared) player.told = player.tracker.combo;
            else if (player.locked && player.told > 0) player.told = 0;
        }
        this.report(world);
    }

    report(world) {
        let combo = 0;
        for (const player of this.players) combo = Math.max(combo, player.told);
        if (combo === this.reported) return;
        this.reported = combo;
        world.combo(combo);
    }

    /**
     * Game over, mode stop, reactions switched off: drop what is staged and every chain (the
     * world hears combo 0 on the next flush). The board's owner and mapping stay with the run.
     */
    calm() {
        this.count = 0;
        for (const player of this.players) {
            player.tracker.reset();
            player.told = 0;
            player.drop = -1;
            player.stash = 0;
            player.locked = false;
            player.cleared = false;
        }
    }

    /** A new run: calm, and the next board seen owns the world's board again. */
    reset() {
        this.calm();
        this.owner = -1;
        this.mapped = true;
    }

    getDiagnostics() {
        return {
            staged: this.count,
            droppedEvents: this.droppedEvents,
            owner: this.owner,
            mapped: this.mapped,
            combo: this.reported,
            level: this.level,
        };
    }
}
