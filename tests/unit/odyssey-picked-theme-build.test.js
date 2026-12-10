// @ts-check
import {
    afterEach, beforeEach, describe, expect, it, vi,
} from 'vitest';
import { OdysseyPickedThemeBuild, PICK_DWELL_MS } from '../../src/ui/odyssey/odyssey-picked-theme-build.js';

const THEMES = { 3: 'geode', 4: 'koi-pond', 5: 'wolfhour' };

/**
 * An OdysseyMode-shaped object on a quiet map with orb 4 picked, its theme loaded, and the theme
 * of orb 3 (the one last played) still paused.
 */
function fakeMode(overrides = {}) {
    const world = {
        quiet: true, moving: false, backgroundQuiet: true, webgpu: true,
        loaded: new Set(['koi-pond']), loading: 0,
        /** @type {string | null} the theme the suspension holds */
        suspended: 'geode',
        /** @type {Record<string, 'building' | 'parked'>} */
        states: { geode: 'parked' },
        released: /** @type {string[]} */ ([]),
        holds: 0,
    };
    const mode = {
        isActive: true,
        isInBoardView: true,
        isEnteringLevel: false,
        selectedLevelId: /** @type {number | null} */ (4),
        _boardReturnOperation: null,
        world,
        boardController: {
            isQuietForSpeculativeWork: () => world.quiet,
            isPlayerMovingMap: () => world.moving,
            holdAdaptiveQuality: () => { world.holds += 1; },
            renderer: { backend: { get isWebGPUBackend() { return world.webgpu; } } },
        },
        isBackgroundPipelineQuiet: () => world.backgroundQuiet,
        odysseyState: { isLevelUnlocked: (/** @type {number} */ levelId) => levelId <= 5 },
        levelRegistry: {
            resolveLevelPresentation: (/** @type {number} */ levelId) => (
                THEMES[levelId] ? { id: levelId, theme: { primary: THEMES[levelId] } } : null),
        },
        deps: {
            themeManager: {
                buildThemeBehindLive: vi.fn(),
                themeInstances: { has: (/** @type {string} */ name) => world.loaded.has(name) },
                inFlightThemeLoads: { get size() { return world.loading; } },
                hiddenBuildState: (/** @type {string} */ name) => world.states[name] ?? null,
                releaseSuspendedThemeUnless: (/** @type {string} */ name) => {
                    if (!world.suspended || world.suspended === name) return false;
                    world.released.push(world.suspended);
                    delete world.states[world.suspended];
                    world.suspended = null;
                    return true;
                },
            },
        },
        ...overrides,
    };
    return mode;
}

/** A builder whose builds stay open until the test settles them. */
function builderFor(mode) {
    /** @type {Array<{ themeName: string, conduct: any, at: number, settle: (parked: boolean) => void }>} */
    const builds = [];
    const builder = new OdysseyPickedThemeBuild(mode, {
        now: () => Date.now(),
        build: (themeName, conduct) => new Promise((resolve) => {
            mode.world.states[themeName] = 'building';
            builds.push({
                themeName,
                conduct,
                at: Date.now(),
                settle: (parked) => {
                    if (parked) {
                        mode.world.states[themeName] = 'parked';
                        mode.world.suspended = themeName;
                    } else {
                        delete mode.world.states[themeName];
                    }
                    resolve(parked);
                },
            });
        }),
    });
    return { builder, builds };
}

describe('Odyssey picked theme build', () => {
    beforeEach(() => { vi.useFakeTimers(); });
    afterEach(() => { vi.useRealTimers(); });

    it('lets the theme of the orb before go, then builds the picked orb\'s after a quiet dwell of its own', async () => {
        const mode = fakeMode();
        const { builder, builds } = builderFor(mode);
        const startedAt = Date.now();
        builder.start();
        await vi.advanceTimersByTimeAsync(5000);
        expect(mode.world.released).toEqual(['geode']);
        expect(builds.map((b) => b.themeName)).toEqual(['koi-pond']);
        // Two dwells: one before the theme is let go, one before the build.
        expect(builds[0].at - startedAt).toBeGreaterThanOrEqual(2 * PICK_DWELL_MS);
        expect(builder.isBusy()).toBe(true);
        expect(builder.hasInHand('koi-pond')).toBe(true);
        builds[0].settle(true);
        await vi.advanceTimersByTimeAsync(5000);
        expect(builder.isBusy()).toBe(false);
        expect(builder.hasInHand('koi-pond')).toBe(true); // parked for the resume
        expect(builder.hasInHand('wolfhour')).toBe(false);
        expect(builds).toHaveLength(1); // one build a pick
        expect(builder.stats).toEqual({ started: 1, parked: 1, letGo: 1 });
        builder.stop();
    });

    it('builds at once after the dwell when no other theme is held', async () => {
        const mode = fakeMode();
        mode.world.suspended = null;
        mode.world.states = {};
        const { builder, builds } = builderFor(mode);
        builder.start();
        await vi.advanceTimersByTimeAsync(5000);
        expect(mode.world.released).toEqual([]);
        expect(builds.map((b) => b.themeName)).toEqual(['koi-pond']);
        builder.stop();
    });

    it('leaves a theme alone that is already parked for the resume', async () => {
        const mode = fakeMode({ selectedLevelId: 3 }); // the orb last played: its theme is the one held
        mode.world.loaded.add('geode');
        const { builder, builds } = builderFor(mode);
        builder.start();
        await vi.advanceTimersByTimeAsync(5000);
        expect(builds).toEqual([]);
        expect(mode.world.released).toEqual([]);
        builder.stop();
    });

    it('does not build the orb just cleared again, until the player picks it anew', async () => {
        const mode = fakeMode({ selectedLevelId: 3 });
        mode.world.loaded.add('geode');
        mode.world.suspended = null;
        mode.world.states = {}; // its theme was let go on the resting map
        const { builder, builds } = builderFor(mode);
        builder.orbCleared(3);
        builder.start();
        await vi.advanceTimersByTimeAsync(5000);
        expect(builds).toEqual([]);
        mode.selectedLevelId = 4; // another orb picked: its theme is built
        await vi.advanceTimersByTimeAsync(5000);
        expect(builds.map((b) => b.themeName)).toEqual(['koi-pond']);
        builds[0].settle(true);
        mode.selectedLevelId = 3; // and back: a pick of the player's own
        await vi.advanceTimersByTimeAsync(5000);
        expect(builds.map((b) => b.themeName)).toEqual(['koi-pond', 'geode']);
        builder.stop();
    });

    it('waits for a quiet map, and the dwell starts again when the map stirs', async () => {
        const mode = fakeMode();
        mode.world.suspended = null;
        mode.world.states = {};
        mode.world.quiet = false;
        const { builder, builds } = builderFor(mode);
        builder.start();
        await vi.advanceTimersByTimeAsync(5000);
        expect(builds).toEqual([]);
        mode.world.quiet = true;
        await vi.advanceTimersByTimeAsync(PICK_DWELL_MS - 50);
        mode.world.quiet = false; // a scroll
        await vi.advanceTimersByTimeAsync(200);
        mode.world.quiet = true;
        await vi.advanceTimersByTimeAsync(PICK_DWELL_MS - 50);
        expect(builds).toEqual([]);
        await vi.advanceTimersByTimeAsync(400);
        expect(builds).toHaveLength(1);
        builder.stop();
    });

    it.each([
        ['no orb is picked', (mode) => { mode.selectedLevelId = null; }],
        ['the orb is locked', (mode) => { mode.selectedLevelId = 9; }],
        ['the theme is not loaded yet', (mode) => { mode.world.loaded.clear(); }],
        ['a theme load is in flight', (mode) => { mode.world.loading = 1; }],
        ['an orb is being entered', (mode) => { mode.isEnteringLevel = true; }],
        ['the return is still on the map', (mode) => { mode._boardReturnOperation = {}; }],
        ['the map is off screen', (mode) => { mode.isInBoardView = false; }],
        ['the map is still building its own chapters', (mode) => { mode.world.backgroundQuiet = false; }],
        ['the map is not on the WebGPU backend', (mode) => { mode.world.webgpu = false; }],
    ])('builds nothing and lets nothing go while %s', async (_, arrange) => {
        const mode = fakeMode();
        arrange(mode);
        const { builder, builds } = builderFor(mode);
        builder.start();
        await vi.advanceTimersByTimeAsync(8000);
        expect(builds).toEqual([]);
        expect(mode.world.released).toEqual([]);
        builder.stop();
    });

    it('builds a new pick\'s theme, each pick once', async () => {
        const mode = fakeMode();
        mode.world.suspended = null;
        mode.world.states = {};
        mode.world.loaded.add('wolfhour');
        const { builder, builds } = builderFor(mode);
        builder.start();
        await vi.advanceTimersByTimeAsync(3000);
        builds[0].settle(false); // parked early or failed: not tried again for this pick
        await vi.advanceTimersByTimeAsync(5000);
        expect(builds).toHaveLength(1);
        mode.selectedLevelId = 5;
        await vi.advanceTimersByTimeAsync(5000);
        expect(builds.map((b) => b.themeName)).toEqual(['koi-pond', 'wolfhour']);
        expect(builder.stats.started).toBe(2);
        builder.stop();
    });

    it('parks the build when the pick changes, the player moves the map or Play is pressed', async () => {
        const mode = fakeMode();
        mode.world.suspended = null;
        mode.world.states = {};
        const { builder, builds } = builderFor(mode);
        builder.start();
        await vi.advanceTimersByTimeAsync(3000);
        const { conduct } = builds[0];
        expect(conduct.parkNow()).toBe(false);
        expect(conduct.standDown()).toBe(false);
        mode.world.moving = true; // a scroll: nothing is built while the map moves
        expect(conduct.parkNow()).toBe(true);
        mode.world.moving = false;
        expect(conduct.parkNow()).toBe(false);
        mode.isEnteringLevel = true; // Play: nothing is built in the gate's passage, the rest under the shut gate
        expect(conduct.parkNow()).toBe(true);
        mode.isEnteringLevel = false;
        expect(conduct.parkNow()).toBe(false);
        mode.selectedLevelId = 5; // another orb picked
        expect(conduct.parkNow()).toBe(true);
        mode.isActive = false; // the mode is going: the build is abandoned
        expect(conduct.standDown()).toBe(true);
        builder.stop();
        expect(conduct.standDown()).toBe(true);
    });

    it('keeps the map\'s adaptive quality out of the build\'s frames', async () => {
        const mode = fakeMode();
        mode.world.suspended = null;
        mode.world.states = {};
        const { builder, builds } = builderFor(mode);
        builder.start();
        await vi.advanceTimersByTimeAsync(1000);
        expect(builds).toHaveLength(1);
        const atStart = mode.world.holds;
        expect(atStart).toBeGreaterThanOrEqual(1);
        await vi.advanceTimersByTimeAsync(1000);
        expect(mode.world.holds).toBeGreaterThan(atStart + 3); // held again on every poll of the build
        builds[0].settle(true);
        await vi.advanceTimersByTimeAsync(500);
        const atEnd = mode.world.holds;
        await vi.advanceTimersByTimeAsync(3000);
        expect(mode.world.holds).toBe(atEnd);
        builder.stop();
    });

    it('survives a build that throws, and a manager without the build', async () => {
        const mode = fakeMode();
        mode.world.suspended = null;
        mode.world.states = {};
        vi.spyOn(console, 'warn').mockImplementation(() => {});
        const builder = new OdysseyPickedThemeBuild(mode, { build: () => { throw new Error('no device'); } });
        builder.start();
        await vi.advanceTimersByTimeAsync(3000);
        expect(builder.isBusy()).toBe(false);
        expect(builder.stats).toEqual({ started: 1, parked: 0, letGo: 0 });
        builder.stop();

        const bare = fakeMode();
        bare.deps.themeManager.buildThemeBehindLive = undefined;
        const { builder: idle, builds } = builderFor(bare);
        idle.start();
        await vi.advanceTimersByTimeAsync(5000);
        expect(builds).toEqual([]);
        expect(bare.world.released).toEqual([]);
        idle.stop();
    });
});
