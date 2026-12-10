// @ts-check
/**
 * @fileoverview Odyssey: the GPU device work between two orbs is done while the map rests.
 *
 * WHY (perf audit 2026-12-09, §14 "the device is made while the map rests" and "a cleared orb's
 * theme is let go while the map rests"). Every orb's theme builds its own renderer on its own
 * GPU device. Making a device holds the browser's GPU process for 35-39 ms and destroying one
 * for 25-49 ms: every canvas stops for that long, a gate's passage included. Since step 1 of
 * that audit no device is made while an orb is played, which left each orb's theme to make its
 * own under the gate, about 0.9 s after the click, where the passage is streaming over the
 * whole screen. The theme of the orb before, kept paused on the map, was disposed there too,
 * when the next theme started.
 *
 * WHAT. Both are done on the map, once it has been quiet for QUIET_DWELL_MS (drawn, no glide, no
 * scroll or tap, frames in budget, no entry, return or interlude) and has been back for
 * SETTLE_MS: the one place where little moves, and not before the world's answer to a cleared
 * orb has played out (the stars landing on it and the light along the rail, up to 3.1 s from
 * the gate's opening: rendering/odyssey/odyssey-flow-answers.js). One piece of work a rest, each
 * after a quiet dwell of its own:
 * - first the theme of an orb just cleared is let go (ThemeManager.releaseSuspendedTheme). It
 *   is not the one entered next; an orb left unfinished keeps its theme for a quick way back in;
 * - then the next orb's device is asked for. Odyssey keeps the spare device
 *   (rendering/theme-device-spare.js) on a hold that still hands out, and asks for the next
 *   spare itself.
 * When the map never came to rest, the device is asked for at the click that enters an orb (the
 * stall then falls before the gate has begun to move, not in its passage), and the theme goes
 * when the next one starts, as it always did. Nothing is requested or destroyed while an orb is
 * played. A spare left from the menu serves the session's first orb.
 *
 * The picked orb's theme is built on the resting map too (odyssey-picked-theme-build.js, begun
 * and ended here with the rest): while it builds nothing else is made or destroyed, and an
 * entry into an orb whose theme is built, or being built, asks for no device at the click.
 *
 * Rollback: ?themeDeviceAtRest=0 (the plain hold: each orb's theme makes its own device);
 * ?clearedOrbThemeLetGo=0 (a cleared orb's theme stays paused until the next theme starts);
 * ?pickedOrbThemeBuild=0 (an orb's theme is built under its entry's gate).
 */
import { readFlag } from '../../core/flags.js';
import {
    getThemeDeviceSpareStats, holdThemeDeviceSpare, primeThemeDevice,
} from '../../rendering/theme-device-spare.js';
import { endOdysseyJourneyThemeBuild } from './odyssey-journey-theme-build.js';
import { OdysseyPickedThemeBuild } from './odyssey-picked-theme-build.js';
import { isOdysseyWorldInterlude } from './odyssey-world-interlude.js';

/** How often the map is looked at while there is work for a rest. */
const POLL_MS = 250;
/** How often it is looked at while there is none (an orb is played, or a spare is held). */
const IDLE_POLL_MS = 1000;
/** How long the map has been quiet before a device is made or destroyed on it. */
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
 *   deps?: { themeManager?: { releaseSuspendedTheme?: (only?: object) => boolean } | null },
 *   _restingDevice?: OdysseyRestingDevice | null,
 *   _pickedThemeBuild?: OdysseyPickedThemeBuild | null,
 * }} OdysseyRestingDeviceMode
 */

/** @returns {boolean} a spare is held or on its way */
function spareInHand() {
    const stats = getThemeDeviceSpareStats();
    return stats.held === true || stats.pending === true;
}

/**
 * Lets a cleared orb's theme go and asks for the next orb's device while the map rests (see the
 * file header).
 */
export class OdysseyRestingDevice {
    /**
     * @param {OdysseyRestingDeviceMode} mode
     * @param {{
     *   now?: () => number, prime?: () => unknown, inHand?: () => boolean,
     *   release?: (theme: object) => boolean, makesDevices?: boolean, letsThemesGo?: boolean,
     * }} [env] test seams, and which of the two pieces of work is on
     */
    constructor(mode, {
        now = () => Date.now(), prime = () => primeThemeDevice(), inHand = spareInHand,
        release = (theme) => mode.deps?.themeManager?.releaseSuspendedTheme?.(theme) === true,
        makesDevices = true, letsThemesGo = true,
    } = {}) {
        this.mode = mode;
        this.now = now;
        this.prime = prime;
        this.inHand = inHand;
        this.release = release;
        this.makesDevices = makesDevices;
        this.letsThemesGo = letsThemesGo;
        /** @type {object | null} The paused theme of an orb just cleared, to let go at rest. */
        this.themeToLetGo = null;
        /** @type {ReturnType<typeof setTimeout> | null} */
        this.timer = null;
        /** When the map was first seen quiet in this run of quiet polls, or null. */
        this.quietSince = null;
        /** When the map was first seen back on screen with nothing in flight on it, or null. */
        this.backSince = null;
        this.stopped = false;
        this.stats = { atRest: 0, atEntry: 0, letGo: 0 };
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
        this.themeToLetGo = null;
    }

    /**
     * The orb just left was cleared: its paused theme goes once the map rests.
     * @param {object | null | undefined} theme what the suspension holds (ThemeManager.getSuspendedTheme)
     */
    clearedOrbLeft(theme) {
        this.themeToLetGo = !this.stopped && this.letsThemesGo && theme ? theme : null;
    }

    /**
     * An orb is being entered: if no spare is held or on its way, ask now, before the gate moves.
     * Not for a theme that needs none: one built, or being built, behind the map.
     * @param {string | null} [themeName] the entered orb's theme
     */
    entryStarting(themeName = null) {
        this.quietSince = null;
        this.backSince = null;
        this.themeToLetGo = null; // the next theme's start resumes it or lets it go
        if (this.stopped || !this.makesDevices || this.inHand()) return false;
        if (this.mode._pickedThemeBuild?.hasInHand(themeName) === true) return false;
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
        // Looked at on every poll, work for a rest or not: the map's time back is counted from
        // the first poll that sees it, so the polls must not stop seeing it.
        if (!this._mapIsBack()) {
            this.backSince = null;
            this.quietSince = null;
            this._schedule(this.mode.isInBoardView ? POLL_MS : IDLE_POLL_MS);
            return;
        }
        if (this.backSince === null) this.backSince = now;
        // The picked orb's theme is being built behind the map: one piece of work at a time.
        if (this.mode._pickedThemeBuild?.isBusy() === true) {
            this.quietSince = null;
            this._schedule(POLL_MS);
            return;
        }
        const letGo = this.themeToLetGo !== null;
        if (!letGo && (!this.makesDevices || this.inHand())) {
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
            // One piece of work a rest: the next waits for a quiet dwell of its own, so two
            // stops never fall on one frame of the map.
            this.quietSince = null;
            if (letGo) {
                const theme = /** @type {object} */ (this.themeToLetGo);
                this.themeToLetGo = null;
                if (this.release(theme)) this.stats.letGo += 1;
                this._schedule(POLL_MS);
                return;
            }
            this.stats.atRest += 1;
            this.prime();
            this._schedule(IDLE_POLL_MS);
            return;
        }
        this._schedule(POLL_MS);
    }
}

/**
 * Odyssey became the active mode: hold the spare, and (unless rolled back) keep handing it out,
 * ask for the next one while the map rests, and let a cleared orb's theme go there.
 * @param {OdysseyRestingDeviceMode} mode
 */
export function beginOdysseyRestingDevice(mode) {
    mode._restingDevice?.stop();
    mode._restingDevice = null;
    const makesDevices = readFlag('themeDeviceAtRest', true);
    const letsThemesGo = readFlag('clearedOrbThemeLetGo', true);
    holdThemeDeviceSpare(true, { handOut: makesDevices });
    mode._pickedThemeBuild?.stop();
    mode._pickedThemeBuild = readFlag('pickedOrbThemeBuild', true) ? new OdysseyPickedThemeBuild(mode) : null;
    mode._pickedThemeBuild?.start();
    if (!makesDevices && !letsThemesGo) return;
    mode._restingDevice = new OdysseyRestingDevice(mode, { makesDevices, letsThemesGo });
    mode._restingDevice.start();
}

/**
 * Odyssey is no longer the active mode: end the hold.
 * @param {OdysseyRestingDeviceMode} mode
 */
export function endOdysseyRestingDevice(mode) {
    mode._restingDevice?.stop();
    mode._restingDevice = null;
    mode._pickedThemeBuild?.stop();
    mode._pickedThemeBuild = null;
    endOdysseyJourneyThemeBuild(mode, { letGo: true });
    holdThemeDeviceSpare(false);
}
