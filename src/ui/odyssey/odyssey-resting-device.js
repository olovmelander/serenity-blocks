// @ts-check
/**
 * @fileoverview Odyssey: the next orb's GPU device is made while the map rests.
 *
 * WHY (perf audit 2026-12-09, §14 "the device is made while the map rests"). Every orb's theme
 * builds its own renderer on its own GPU device, and making a device holds the browser's GPU
 * process for 35-39 ms: every canvas stops for that long, the gate's passage included. Since
 * step 1 of that audit no device is made while an orb is played, which left each orb's theme to
 * make its own under the gate, about 0.9 s after the click, where the passage is streaming over
 * the whole screen.
 *
 * WHAT. Odyssey keeps the spare device (rendering/theme-device-spare.js) on a hold that still
 * hands out, and asks for the next spare itself:
 * - on the map, once it has been quiet for QUIET_DWELL_MS (drawn, no glide, no scroll or tap,
 *   frames in budget, no entry, return or interlude) and has been back for SETTLE_MS: the one
 *   place where little moves, and not before the world's answer to a cleared orb has played
 *   out (the stars landing on it and the light along the rail, up to 3.1 s from the gate's
 *   opening: rendering/odyssey/odyssey-flow-answers.js);
 * - at the click that enters an orb, when the map never came to rest: the stall then falls
 *   before the gate has begun to move, not in its passage.
 * Nothing is ever requested while an orb is played. A spare left from the menu serves the
 * session's first orb.
 *
 * Rollback: ?themeDeviceAtRest=0 (the plain hold: each orb's theme makes its own device).
 */
import { readFlag } from '../../core/flags.js';
import {
    getThemeDeviceSpareStats, holdThemeDeviceSpare, primeThemeDevice,
} from '../../rendering/theme-device-spare.js';
import { isOdysseyWorldInterlude } from './odyssey-world-interlude.js';

/** How often the map is looked at while a spare is wanted. */
const POLL_MS = 250;
/** How often it is looked at while nothing is wanted (an orb is played, or a spare is held). */
const IDLE_POLL_MS = 1000;
/** How long the map has been quiet before a device is made on it. */
export const QUIET_DWELL_MS = 1200;
/** How long the map has been back (from an orb, a return, an interlude, the load) before one is. */
export const SETTLE_MS = 3000;

/**
 * The OdysseyMode members read here (OdysseyMode is not type-checked).
 * @typedef {{
 *   isActive?: boolean,
 *   isInBoardView?: boolean,
 *   isEnteringLevel?: boolean,
 *   _boardReturnOperation?: object | null,
 *   boardController?: { isQuietForSpeculativeWork?: () => boolean } | null,
 *   _restingDevice?: OdysseyRestingDevice | null,
 * }} OdysseyRestingDeviceMode
 */

/** @returns {boolean} a spare is held or on its way */
function spareInHand() {
    const stats = getThemeDeviceSpareStats();
    return stats.held === true || stats.pending === true;
}

/** Asks for the next orb's device while the map rests (see the file header). */
export class OdysseyRestingDevice {
    /**
     * @param {OdysseyRestingDeviceMode} mode
     * @param {{ now?: () => number, prime?: () => unknown, inHand?: () => boolean }} [env] test seams
     */
    constructor(mode, { now = () => Date.now(), prime = () => primeThemeDevice(), inHand = spareInHand } = {}) {
        this.mode = mode;
        this.now = now;
        this.prime = prime;
        this.inHand = inHand;
        /** @type {ReturnType<typeof setTimeout> | null} */
        this.timer = null;
        /** When the map was first seen quiet in this run of quiet polls, or null. */
        this.quietSince = null;
        /** When the map was first seen back on screen with nothing in flight on it, or null. */
        this.backSince = null;
        this.stopped = false;
        this.stats = { atRest: 0, atEntry: 0 };
    }

    start() {
        this.stopped = false;
        this._schedule(POLL_MS);
    }

    stop() {
        this.stopped = true;
        if (this.timer) clearTimeout(this.timer);
        this.timer = null;
        this.quietSince = null;
        this.backSince = null;
    }

    /** An orb is being entered: if no spare is held or on its way, ask now, before the gate moves. */
    entryStarting() {
        this.quietSince = null;
        this.backSince = null;
        if (this.stopped || this.inHand()) return false;
        this.stats.atEntry += 1;
        this.prime();
        return true;
    }

    /** @param {number} delayMs */
    _schedule(delayMs) {
        if (this.stopped || this.timer) return;
        this.timer = setTimeout(() => {
            this.timer = null;
            this._tick();
        }, delayMs);
    }

    /** The map is on screen with no entry, return or interlude on it. */
    _mapIsBack() {
        const { mode } = this;
        return Boolean(mode.isActive && mode.isInBoardView && !mode.isEnteringLevel && !mode._boardReturnOperation
            && !isOdysseyWorldInterlude(/** @type {any} */ (mode)));
    }

    _tick() {
        if (this.stopped) return;
        const now = this.now();
        // Looked at on every poll, a spare in hand or not: the map's time back is counted from
        // the first poll that sees it, so the polls must not stop seeing it.
        if (!this._mapIsBack()) {
            this.backSince = null;
            this.quietSince = null;
            this._schedule(this.mode.isInBoardView ? POLL_MS : IDLE_POLL_MS);
            return;
        }
        if (this.backSince === null) this.backSince = now;
        if (this.inHand()) {
            this.quietSince = null;
            this._schedule(IDLE_POLL_MS);
            return;
        }
        if (this.mode.boardController?.isQuietForSpeculativeWork?.() !== true) {
            this.quietSince = null;
            this._schedule(POLL_MS);
            return;
        }
        if (this.quietSince === null) this.quietSince = now;
        if (now - this.quietSince >= QUIET_DWELL_MS && now - this.backSince >= SETTLE_MS) {
            this.quietSince = null;
            this.stats.atRest += 1;
            this.prime();
            this._schedule(IDLE_POLL_MS);
            return;
        }
        this._schedule(POLL_MS);
    }
}

/**
 * Odyssey became the active mode: hold the spare, and (unless rolled back) keep handing it out and
 * ask for the next one while the map rests.
 * @param {OdysseyRestingDeviceMode} mode
 */
export function beginOdysseyRestingDevice(mode) {
    mode._restingDevice?.stop();
    mode._restingDevice = null;
    const enabled = readFlag('themeDeviceAtRest', true);
    holdThemeDeviceSpare(true, { handOut: enabled });
    if (!enabled) return;
    mode._restingDevice = new OdysseyRestingDevice(mode);
    mode._restingDevice.start();
}

/**
 * Odyssey is no longer the active mode: end the hold.
 * @param {OdysseyRestingDeviceMode} mode
 */
export function endOdysseyRestingDevice(mode) {
    mode._restingDevice?.stop();
    mode._restingDevice = null;
    holdThemeDeviceSpare(false);
}
