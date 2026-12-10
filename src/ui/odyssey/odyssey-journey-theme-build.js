// @ts-check
/**
 * @fileoverview Odyssey: the next orb's theme is built while the cleared orb's sheet is read.
 *
 * WHY (perf audit 2026-12-09, §14 "the journey's own flow"). Continue from a cleared orb rides
 * the rail to the next one and enters it, and that entry built the next orb's theme under its
 * gate: the gate's passage stood 0.3-1.4 s for the build alone and stuttered while it stood
 * (presented frames 13-33 ms apart for as long as it stood), and from the second orb in a row the
 * theme's GPU device was made as the gate began to move (the display stopped for 41 ms). The
 * map's own answer (odyssey-picked-theme-build.js) does not reach it: the map never rests
 * between two orbs of a journey. From Continue to play nothing on screen stands still, so
 * nothing can be built there unseen. The completion sheet before it is read for 9-11 s over the
 * cleared orb's theme, dimmed, and the next orb is already known and its theme loaded.
 *
 * WHAT. SHEET_DWELL_MS after the sheet is up (its own entrance has played), the next orb's
 * theme is built hidden behind the cleared orb's and held aside
 * (ThemeManager.buildThemeBehindActive: the in-play switch's recipe without the swap). The
 * entry's own switch takes it and the resume is the quick one. One build a sheet:
 * - Continue pressed while it builds holds the build as far as it got, and the entry builds
 *   what is left under its gate, as it always did: the return's gate is not built in either;
 * - a journey that ends on the map instead (Map on the sheet or on the way) keeps the theme
 *   while that orb is the one picked there, so Play still takes it, and lets it go once the
 *   map is quiet with another orb picked, unless that pick's own build got there first.
 * On the WebGL2 backend, and wherever an in-play switch would not build behind the playing
 * theme, nothing is built and the entry is as it was.
 *
 * Rollback: ?journeyThemeBuild=0 (the next orb's theme is built under its entry's gate).
 */
import { readFlag } from '../../core/flags.js';

/** How often the sheet, then the journey, is looked at. */
const POLL_MS = 200;
/** How often the map is looked at while it keeps the theme for the picked orb. */
const MAP_POLL_MS = 500;
/** How long the sheet has been up before the next orb's theme is built behind it. */
export const SHEET_DWELL_MS = 3000;

/**
 * The OdysseyMode members read here (OdysseyMode is not type-checked).
 * @typedef {{
 *   isActive?: boolean,
 *   isInBoardView?: boolean,
 *   isEnteringLevel?: boolean,
 *   selectedLevelId?: number | null,
 *   _journeyFlowOperation?: object | null,
 *   _boardReturnOperation?: object | null,
 *   _isLevelSessionCurrent?: (session: any, retirementGeneration: any) => boolean,
 *   boardController?: { isQuietForSpeculativeWork?: () => boolean } | null,
 *   deps?: { themeManager?: any },
 *   _journeyThemeBuild?: OdysseyJourneyThemeBuild | null,
 * }} OdysseyJourneyThemeBuildMode
 */

/**
 * @typedef {{ standDown: () => boolean, parkNow: () => boolean }} BuildConduct
 */

/** Builds one sheet's destination theme and sees it taken or let go (see the file header). */
export class OdysseyJourneyThemeBuild {
    /**
     * @param {OdysseyJourneyThemeBuildMode} mode
     * @param {string} themeName the next orb's theme
     * @param {number | null} levelId the next orb
     * @param {any} session the cleared orb's session, whose sheet is read
     * @param {{
     *   now?: () => number,
     *   build?: (themeName: string, conduct: BuildConduct) => Promise<boolean> | boolean,
     * }} [env] test seams
     */
    constructor(mode, themeName, levelId, session, {
        now = () => Date.now(),
        build = (name, conduct) => mode.deps?.themeManager?.buildThemeBehindActive?.(name, conduct) ?? false,
    } = {}) {
        this.mode = mode;
        this.themeName = themeName;
        this.levelId = levelId;
        this.session = session;
        this.retirementGeneration = session?.retirementGeneration;
        this.now = now;
        this.build = build;
        /** @type {ReturnType<typeof setTimeout> | null} */
        this.timer = null;
        this.since = now();
        /** 'sheet' (waiting to build), 'building', 'held' (built, to be taken or let go), 'done'. */
        this.phase = 'sheet';
        this.stopped = false;
        this.stats = {
            started: 0, held: 0, taken: 0, letGo: 0,
        };
    }

    start() {
        this._schedule();
    }

    /** The mode is going, or another sheet's build takes over: a build in flight stands down. */
    stop() {
        this.stopped = true;
        this.phase = 'done';
        if (this.timer) clearTimeout(this.timer);
        this.timer = null;
    }

    /** @returns {boolean} the build is in flight */
    isBusy() {
        return this.phase === 'building';
    }

    /** @param {number} [delayMs] */
    _schedule(delayMs = POLL_MS) {
        if (this.stopped || this.timer || this.phase === 'done') return;
        this.timer = setTimeout(() => {
            this.timer = null;
            this._tick();
        }, delayMs);
    }

    /** The sheet is still being read: the cleared orb's session is current and Continue not pressed. */
    _sheetIsRead() {
        const { mode } = this;
        return mode.isActive === true && !mode._journeyFlowOperation && mode.isInBoardView !== true
            && mode._isLevelSessionCurrent?.(this.session, this.retirementGeneration) === true;
    }

    /** The journey ended on the map: no ride, no entry, no return in flight. */
    _journeyEndedOnMap() {
        const { mode } = this;
        return mode.isInBoardView === true && !mode._journeyFlowOperation && !mode.isEnteringLevel
            && !mode._boardReturnOperation;
    }

    _tick() {
        if (this.stopped || this.phase === 'done') return;
        const { mode } = this;
        const manager = mode.deps?.themeManager;
        if (mode.isActive !== true || !manager) {
            this.phase = 'done';
            return;
        }
        if (this.phase === 'sheet') {
            if (!this._sheetIsRead()) {
                this.phase = 'done'; // Continue or Map before the dwell: the entry builds it, as it did
                return;
            }
            // The sheet's own prefetch loads the theme (its import and init) before anything is built.
            const loaded = manager.themeInstances?.has?.(this.themeName) === true
                && (manager.inFlightThemeLoads?.size ?? 0) === 0;
            if (loaded && this.now() - this.since >= SHEET_DWELL_MS) this._build();
        } else if (this.phase === 'held') {
            const state = manager.hiddenBuildState?.(this.themeName) ?? null;
            if (state === null) {
                // Taken by the entry's switch, or let go by a build of the map's.
                this.stats.taken += 1;
                this.phase = 'done';
                return;
            }
            if (this._journeyEndedOnMap()) {
                // Kept while its orb is the one picked: Play takes it. Another orb picked: let go.
                if (mode.selectedLevelId !== this.levelId
                    && mode.boardController?.isQuietForSpeculativeWork?.() === true) {
                    if (manager.releaseHeldTheme?.() === true) this.stats.letGo += 1;
                    this.phase = 'done';
                    return;
                }
                this._schedule(MAP_POLL_MS);
                return;
            }
        }
        this._schedule();
    }

    _build() {
        const { mode } = this;
        this.phase = 'building';
        this.stats.started += 1;
        /** @type {BuildConduct} */
        const conduct = {
            standDown: () => this.stopped || mode.isActive !== true,
            // Continue pressed (the return's gate is not built in), the sheet left for the map,
            // or an entry begun: hold it as it is.
            parkNow: () => !this._sheetIsRead(),
        };
        Promise.resolve()
            .then(() => this.build(this.themeName, conduct))
            .then((held) => held === true, (error) => {
                console.warn('[Odyssey] The next orb\'s theme was not built behind the sheet:', this.themeName, error);
                return false;
            })
            .then((held) => {
                if (this.stopped) return;
                if (held) this.stats.held += 1;
                this.phase = held ? 'held' : 'done';
                this._schedule();
            });
    }
}

/**
 * A cleared orb's completion sheet is up and the journey has a next orb: build that orb's theme
 * behind the sheet once it has been read for a while (see the file header).
 * @param {OdysseyJourneyThemeBuildMode} mode
 * @param {{ id?: number, theme?: { primary?: string } } | null | undefined} nextLevel the destination, as presented
 * @param {any} session the cleared orb's session
 * @returns {OdysseyJourneyThemeBuild | null}
 */
export function beginOdysseyJourneyThemeBuild(mode, nextLevel, session) {
    endOdysseyJourneyThemeBuild(mode);
    const themeName = nextLevel?.theme?.primary;
    if (!themeName || typeof mode.deps?.themeManager?.buildThemeBehindActive !== 'function') return null;
    if (!readFlag('journeyThemeBuild', true)) return null;
    const levelId = Number.isFinite(nextLevel?.id) ? Number(nextLevel?.id) : null;
    const build = new OdysseyJourneyThemeBuild(mode, themeName, levelId, session);
    mode._journeyThemeBuild = build;
    build.start();
    return build;
}

/**
 * Stop looking after a sheet's build (another sheet, or the mode is going). A theme it holds
 * stays the theme manager's, for the next switch or build there to take or let go; when the
 * mode itself is going (`letGo`) no entry is left to take it, and it is let go here.
 * @param {OdysseyJourneyThemeBuildMode} mode
 * @param {{ letGo?: boolean }} [options]
 */
export function endOdysseyJourneyThemeBuild(mode, { letGo = false } = {}) {
    mode._journeyThemeBuild?.stop();
    mode._journeyThemeBuild = null;
    if (letGo) mode.deps?.themeManager?.releaseHeldTheme?.();
}
