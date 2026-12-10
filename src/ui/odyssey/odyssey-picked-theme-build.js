// @ts-check
/**
 * @fileoverview Odyssey: the picked orb's theme is built behind the map while its card is open.
 *
 * WHY (perf audit 2026-12-09, §11 step 3 and §14 "the picked orb's theme is built behind the
 * map"). An orb's theme was built under the entry's gate: 0.2-1.6 s of every first entry in which
 * the gate stood shut for the build alone, with the build's stalls in its passage. Entering an
 * orb whose theme is built is the ceremony and nothing more (2.3-2.5 s against 3.0-3.6 s).
 * Nothing the player sees needs the build to wait for the click: the map already loads the
 * picked orb's theme when its card opens (odyssey-theme-prefetch.js).
 *
 * WHAT. Once an orb the player may enter has been picked and the map has been quiet for
 * PICK_DWELL_MS (drawn, no glide, no scroll or tap, frames in budget, its own chapters built, no
 * entry, return or interlude), the orb's theme is built hidden behind the map and parked
 * (ThemeManager.buildThemeBehindLive: the in-play switch's recipe, made to leave the scene in
 * front its frames). Play then resumes it. One build a pick:
 * - another theme still paused from the last orb is let go first, and the build waits a quiet
 *   dwell of its own after that (one stop of the GPU process a rest, as in
 *   odyssey-resting-device.js);
 * - Play pressed while it builds parks the build as far as it got, and the entry's own switch
 *   resumes it under the shut gate and builds what is left there, as it always did. Built on
 *   through the closing gate it put its stalls in the gate's passage (measured 2026-12-10: up
 *   to seven gaps of 21-46 ms where there were none);
 * - when the player picks another orb or moves the map, the build is parked the same way:
 *   nothing is built, and no device destroyed, while the map moves;
 * - the orb just cleared is left alone: its theme was let go on purpose (the next orb is
 *   another's);
 * - the map's adaptive quality sits the build out (OdysseyBoardController.holdAdaptiveQuality):
 *   the frames are slowed by the build, not by the map, and read as the map's they cost it a
 *   step of resolution and one synchronous pipeline (measured 2026-12-10: 1.25 to 1.13, a
 *   58 ms stop).
 * The map must be on the WebGPU backend: only there is every pipeline created off the frame.
 *
 * Rollback: ?pickedOrbThemeBuild=0 (the theme is built under the entry's gate).
 */
import { isOdysseyWorldInterlude } from './odyssey-world-interlude.js';

/** How often the map is looked at while a pick waits for its build. */
const POLL_MS = 150;
/** How often it is looked at while there is nothing to build. */
const IDLE_POLL_MS = 500;
/** How long the map has been quiet, the orb picked, before its theme is built behind it. */
export const PICK_DWELL_MS = 300;

/**
 * The OdysseyMode members read here (OdysseyMode is not type-checked).
 * @typedef {{
 *   isActive?: boolean,
 *   isInBoardView?: boolean,
 *   isEnteringLevel?: boolean,
 *   selectedLevelId?: number | null,
 *   _boardReturnOperation?: object | null,
 *   boardController?: {
 *     isQuietForSpeculativeWork?: () => boolean,
 *     isPlayerMovingMap?: () => boolean,
 *     holdAdaptiveQuality?: (ms?: number) => void,
 *     renderer?: { backend?: { isWebGPUBackend?: boolean } | null } | null,
 *   } | null,
 *   isBackgroundPipelineQuiet?: () => boolean,
 *   odysseyState?: { isLevelUnlocked?: (levelId: number) => boolean } | null,
 *   levelRegistry?: { resolveLevelPresentation?: (levelId: number) => any } | null,
 *   deps?: { themeManager?: any },
 *   _pickedThemeBuild?: OdysseyPickedThemeBuild | null,
 * }} OdysseyPickedThemeBuildMode
 */

/**
 * @typedef {{ standDown: () => boolean, parkNow: () => boolean }} BuildConduct
 * @typedef {{ levelId: number, themeName: string }} Pick
 */

/** Builds the picked orb's theme behind the resting map (see the file header). */
export class OdysseyPickedThemeBuild {
    /**
     * @param {OdysseyPickedThemeBuildMode} mode
     * @param {{
     *   now?: () => number,
     *   build?: (themeName: string, conduct: BuildConduct) => Promise<boolean> | boolean,
     * }} [env] test seams
     */
    constructor(mode, {
        now = () => Date.now(),
        build = (themeName, conduct) => mode.deps?.themeManager?.buildThemeBehindLive?.(themeName, conduct) ?? false,
    } = {}) {
        this.mode = mode;
        this.now = now;
        this.build = build;
        /** @type {ReturnType<typeof setTimeout> | null} */
        this.timer = null;
        /** The orb the selection was last seen on, and whether its one build has been spent. */
        this.pickId = /** @type {number | null} */ (null);
        this.pickSpent = false;
        /** The orb just cleared, while the selection stays on it: its theme is not built again. */
        this.clearedLevelId = /** @type {number | null} */ (null);
        /** When the map was first seen quiet in this run of quiet polls, or null. */
        this.quietSince = /** @type {number | null} */ (null);
        /** @type {{ themeName: string, done: Promise<boolean> } | null} The build in flight. */
        this.building = null;
        this.stopped = false;
        this.stats = { started: 0, parked: 0, letGo: 0 };
    }

    start() {
        this.stopped = false;
        this._schedule(IDLE_POLL_MS);
    }

    /** The mode is going: a build in flight stands down at its next frame (see _build). */
    stop() {
        this.stopped = true;
        if (this.timer) clearTimeout(this.timer);
        this.timer = null;
        this.quietSince = null;
        this.pickId = null;
        this.clearedLevelId = null;
    }

    /** @returns {boolean} a build is in flight: other work on the map waits for it */
    isBusy() {
        return this.building !== null;
    }

    /**
     * Whether `themeName` needs no device of its own at an entry: it is being built here, or it
     * is parked for the resume.
     * @param {string | null | undefined} themeName
     * @returns {boolean}
     */
    hasInHand(themeName) {
        if (!themeName) return false;
        if (this.building?.themeName === themeName) return true;
        return Boolean(this.mode.deps?.themeManager?.hiddenBuildState?.(themeName));
    }

    /**
     * The orb just left was cleared: its theme is let go on the resting map, not built again.
     * @param {number | null | undefined} levelId
     */
    orbCleared(levelId) {
        this.clearedLevelId = Number.isFinite(levelId) ? /** @type {number} */ (levelId) : null;
    }

    /** @param {number} delayMs */
    _schedule(delayMs) {
        if (this.stopped || this.timer) return;
        this.timer = setTimeout(() => {
            this.timer = null;
            this._tick();
        }, delayMs);
    }

    /**
     * The picked orb, if its theme is still to be built: one the player may enter, not the one
     * just cleared, its theme loaded and neither built nor being built.
     * @returns {Pick | null}
     */
    _pickToBuild() {
        const { mode } = this;
        const levelId = mode.selectedLevelId;
        if (typeof levelId !== 'number' || !Number.isFinite(levelId)) {
            this.pickId = null;
            return null;
        }
        if (levelId !== this.pickId) {
            this.pickId = levelId;
            this.pickSpent = false;
            this.quietSince = null; // the dwell is the new pick's
            if (levelId !== this.clearedLevelId) this.clearedLevelId = null;
        }
        if (this.pickSpent || levelId === this.clearedLevelId) return null;
        if (mode.odysseyState?.isLevelUnlocked?.(levelId) !== true) return null;
        const themeName = mode.levelRegistry?.resolveLevelPresentation?.(levelId)?.theme?.primary;
        const manager = mode.deps?.themeManager;
        if (!themeName || typeof manager?.buildThemeBehindLive !== 'function') return null;
        if (manager.hiddenBuildState?.(themeName)) {
            this.pickSpent = true; // the theme of the orb just left, or one built for an earlier pick
            return null;
        }
        // The pick's own prefetch loads the theme (its import and init) before anything is built.
        if (manager.themeInstances?.has?.(themeName) !== true || (manager.inFlightThemeLoads?.size ?? 0) > 0) return null;
        return { levelId, themeName };
    }

    /** The map is on screen and quiet, on the WebGPU backend, with nothing of its own in flight. */
    _mapAtRest() {
        const { mode } = this;
        if (!mode.isActive || !mode.isInBoardView || mode.isEnteringLevel || mode._boardReturnOperation
            || isOdysseyWorldInterlude(/** @type {any} */ (mode))) return false;
        const board = mode.boardController;
        if (board?.isQuietForSpeculativeWork?.() !== true) return false;
        if (board.renderer?.backend?.isWebGPUBackend !== true) return false;
        return mode.isBackgroundPipelineQuiet?.() !== false;
    }

    _tick() {
        if (this.stopped) return;
        if (this.building) {
            this.mode.boardController?.holdAdaptiveQuality?.(); // until two seconds after the build
            this._schedule(POLL_MS);
            return;
        }
        const pick = this._pickToBuild();
        if (!pick) {
            this.quietSince = null;
            this._schedule(IDLE_POLL_MS);
            return;
        }
        if (!this._mapAtRest()) {
            this.quietSince = null;
            this._schedule(POLL_MS);
            return;
        }
        const now = this.now();
        if (this.quietSince === null) this.quietSince = now;
        if (now - this.quietSince < PICK_DWELL_MS) {
            this._schedule(POLL_MS);
            return;
        }
        // One piece of work a rest: whatever follows waits for a quiet dwell of its own.
        this.quietSince = null;
        if (this.mode.deps?.themeManager?.releaseSuspendedThemeUnless?.(pick.themeName) === true) {
            this.stats.letGo += 1;
            this._schedule(POLL_MS);
            return;
        }
        this._build(pick);
        this._schedule(POLL_MS);
    }

    /** @param {Pick} pick */
    _build(pick) {
        const { mode } = this;
        this.pickSpent = true;
        this.stats.started += 1;
        mode.boardController?.holdAdaptiveQuality?.();
        /** @type {BuildConduct} */
        const conduct = {
            standDown: () => this.stopped || mode.isActive !== true,
            // Another orb picked, an entry begun (the gate's passage is not built in), or the
            // player moves the map: park it as it is.
            parkNow: () => mode.selectedLevelId !== pick.levelId || mode.isEnteringLevel === true
                || mode.boardController?.isPlayerMovingMap?.() === true,
        };
        /** @type {{ themeName: string, done: Promise<boolean> }} */
        const building = { themeName: pick.themeName, done: Promise.resolve(false) };
        building.done = Promise.resolve()
            .then(() => this.build(pick.themeName, conduct))
            .then((parked) => parked === true, (error) => {
                console.warn('[Odyssey] The picked orb\'s theme was not built behind the map:', pick.themeName, error);
                return false;
            })
            .then((parked) => {
                if (parked) this.stats.parked += 1;
                if (this.building === building) this.building = null;
                return parked;
            });
        this.building = building;
    }
}
