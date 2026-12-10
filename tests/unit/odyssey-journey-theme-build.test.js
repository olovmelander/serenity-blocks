// @ts-check
import {
    afterEach, beforeEach, describe, expect, it, vi,
} from 'vitest';
import {
    OdysseyJourneyThemeBuild, SHEET_DWELL_MS, beginOdysseyJourneyThemeBuild, endOdysseyJourneyThemeBuild,
} from '../../src/ui/odyssey/odyssey-journey-theme-build.js';

const NEXT = { id: 13, theme: { primary: 'koi-pond' } };

/**
 * An OdysseyMode-shaped object with orb 12 cleared and its completion sheet up: the session is
 * current, no flow has begun, and the next orb's theme is loaded by the sheet's prefetch.
 */
function fakeMode(overrides = {}) {
    const world = {
        sessionCurrent: true,
        loaded: new Set(['koi-pond']),
        loading: 0,
        quiet: true,
        /** @type {Record<string, 'building' | 'parked'>} */
        states: {},
        released: 0,
    };
    const session = { retirementGeneration: 7 };
    const mode = {
        isActive: true,
        isInBoardView: false,
        isEnteringLevel: false,
        selectedLevelId: /** @type {number | null} */ (12),
        _journeyFlowOperation: /** @type {object | null} */ (null),
        _boardReturnOperation: /** @type {object | null} */ (null),
        _journeyThemeBuild: /** @type {OdysseyJourneyThemeBuild | null} */ (null),
        _isLevelSessionCurrent: vi.fn((/** @type {any} */ s, /** @type {any} */ generation) => (
            world.sessionCurrent && s === session && generation === 7)),
        boardController: { isQuietForSpeculativeWork: () => world.quiet },
        world,
        session,
        deps: {
            themeManager: {
                buildThemeBehindActive: vi.fn(),
                themeInstances: { has: (/** @type {string} */ name) => world.loaded.has(name) },
                inFlightThemeLoads: { get size() { return world.loading; } },
                hiddenBuildState: (/** @type {string} */ name) => world.states[name] ?? null,
                releaseHeldTheme: vi.fn(() => {
                    const held = Object.keys(world.states).length > 0;
                    world.states = {};
                    if (held) world.released += 1;
                    return held;
                }),
            },
        },
        ...overrides,
    };
    return mode;
}

/** A build of the sheet's whose theme build stays open until the test settles it. */
function buildFor(mode, themeName = 'koi-pond', levelId = 13) {
    /** @type {Array<{ themeName: string, conduct: any, at: number, settle: (held: boolean) => void }>} */
    const builds = [];
    const build = new OdysseyJourneyThemeBuild(mode, themeName, levelId, mode.session, {
        now: () => Date.now(),
        build: (name, conduct) => new Promise((resolve) => {
            mode.world.states[name] = 'building';
            builds.push({
                themeName: name,
                conduct,
                at: Date.now(),
                settle: (held) => {
                    if (held) mode.world.states[name] = 'parked';
                    else delete mode.world.states[name];
                    resolve(held);
                },
            });
        }),
    });
    return { build, builds };
}

describe('Odyssey journey theme build', () => {
    beforeEach(() => {
        vi.useFakeTimers();
        vi.spyOn(console, 'warn').mockImplementation(() => {});
    });

    afterEach(() => {
        vi.useRealTimers();
        vi.unstubAllGlobals();
        vi.restoreAllMocks();
    });

    it('builds the next orb\'s theme once the sheet has been up for the dwell', async () => {
        const mode = fakeMode();
        const { build, builds } = buildFor(mode);
        const startedAt = Date.now();
        build.start();

        await vi.advanceTimersByTimeAsync(SHEET_DWELL_MS - 250);
        expect(builds).toHaveLength(0); // the sheet's own entrance plays on a still backdrop
        await vi.advanceTimersByTimeAsync(500);
        expect(builds).toHaveLength(1);
        expect(builds[0].themeName).toBe('koi-pond');
        expect(builds[0].at - startedAt).toBeGreaterThanOrEqual(SHEET_DWELL_MS);
        expect(build.isBusy()).toBe(true);
        expect(build.stats).toMatchObject({ started: 1, held: 0 });

        builds[0].settle(true);
        await vi.advanceTimersByTimeAsync(0);
        expect(build.phase).toBe('held');
        expect(build.isBusy()).toBe(false);
        expect(build.stats).toMatchObject({ started: 1, held: 1 });
        await vi.advanceTimersByTimeAsync(20000);
        expect(builds).toHaveLength(1); // one build a sheet
    });

    it('waits for the sheet\'s prefetch to have loaded the theme', async () => {
        const mode = fakeMode();
        mode.world.loaded.clear();
        const { build, builds } = buildFor(mode);
        build.start();
        await vi.advanceTimersByTimeAsync(SHEET_DWELL_MS + 2000);
        expect(builds).toHaveLength(0);

        mode.world.loaded.add('koi-pond');
        mode.world.loading = 1; // another import is still in flight
        await vi.advanceTimersByTimeAsync(1000);
        expect(builds).toHaveLength(0);
        mode.world.loading = 0;
        await vi.advanceTimersByTimeAsync(400);
        expect(builds).toHaveLength(1);
    });

    it.each([
        ['Continue', (mode) => { mode._journeyFlowOperation = {}; }],
        ['Map', (mode) => { mode.isInBoardView = true; }],
        ['a retired session', (mode) => { mode.world.sessionCurrent = false; }],
        ['the mode ending', (mode) => { mode.isActive = false; }],
    ])('builds nothing after %s before the dwell: the entry builds it, as it did', async (_name, leave) => {
        const mode = fakeMode();
        const { build, builds } = buildFor(mode);
        build.start();
        await vi.advanceTimersByTimeAsync(1000);
        leave(mode);
        await vi.advanceTimersByTimeAsync(SHEET_DWELL_MS + 5000);
        expect(builds).toHaveLength(0);
        expect(build.phase).toBe('done');
        expect(build.stats.started).toBe(0);
        expect(vi.getTimerCount()).toBe(0); // nothing left polling
    });

    it('tells the build to hold as it is once the sheet is no longer read, and to stand down with the mode', async () => {
        const mode = fakeMode();
        const { build, builds } = buildFor(mode);
        build.start();
        await vi.advanceTimersByTimeAsync(SHEET_DWELL_MS + 400);
        const { conduct } = builds[0];
        expect(conduct.parkNow()).toBe(false);
        expect(conduct.standDown()).toBe(false);

        mode._journeyFlowOperation = {}; // Continue: the return's gate is not built in
        expect(conduct.parkNow()).toBe(true);
        expect(conduct.standDown()).toBe(false);
        mode._journeyFlowOperation = null;
        mode.isInBoardView = true; // Map
        expect(conduct.parkNow()).toBe(true);
        mode.isInBoardView = false;
        mode.world.sessionCurrent = false;
        expect(conduct.parkNow()).toBe(true);

        mode.isActive = false;
        expect(conduct.standDown()).toBe(true);
        mode.isActive = true;
        build.stop();
        expect(conduct.standDown()).toBe(true);
    });

    it('sees the entry take the held theme, and is done', async () => {
        const mode = fakeMode();
        const { build, builds } = buildFor(mode);
        build.start();
        await vi.advanceTimersByTimeAsync(SHEET_DWELL_MS + 400);
        builds[0].settle(true);
        await vi.advanceTimersByTimeAsync(0);

        mode._journeyFlowOperation = {}; // Continue: the ride and the entry
        mode.world.sessionCurrent = false;
        await vi.advanceTimersByTimeAsync(3000);
        expect(build.phase).toBe('held'); // kept through the ride
        expect(mode.deps.themeManager.releaseHeldTheme).not.toHaveBeenCalled();

        delete mode.world.states['koi-pond']; // the entry's switch took it: the suspended place's now
        await vi.advanceTimersByTimeAsync(400);
        expect(build.phase).toBe('done');
        expect(build.stats).toMatchObject({ held: 1, taken: 1, letGo: 0 });
        expect(vi.getTimerCount()).toBe(0);
    });

    it('keeps the theme on the map while its orb is the one picked, so Play takes it', async () => {
        const mode = fakeMode();
        const { build, builds } = buildFor(mode);
        build.start();
        await vi.advanceTimersByTimeAsync(SHEET_DWELL_MS + 400);
        builds[0].settle(true);
        await vi.advanceTimersByTimeAsync(0);

        mode.isInBoardView = true; // Map on the sheet: the map picks the next orb
        mode.world.sessionCurrent = false;
        mode.selectedLevelId = 13;
        await vi.advanceTimersByTimeAsync(30000);
        expect(build.phase).toBe('held');
        expect(mode.deps.themeManager.releaseHeldTheme).not.toHaveBeenCalled();

        mode.isEnteringLevel = true; // Play
        delete mode.world.states['koi-pond'];
        await vi.advanceTimersByTimeAsync(600);
        expect(build.stats).toMatchObject({ taken: 1, letGo: 0 });
        expect(build.phase).toBe('done');
    });

    it('lets the theme go once the map is quiet with another orb picked', async () => {
        const mode = fakeMode();
        const { build, builds } = buildFor(mode);
        build.start();
        await vi.advanceTimersByTimeAsync(SHEET_DWELL_MS + 400);
        builds[0].settle(true);
        await vi.advanceTimersByTimeAsync(0);

        mode.isInBoardView = true;
        mode.world.sessionCurrent = false;
        mode.selectedLevelId = 9;
        mode.world.quiet = false; // the map is still moving to the pick
        await vi.advanceTimersByTimeAsync(3000);
        expect(mode.deps.themeManager.releaseHeldTheme).not.toHaveBeenCalled();
        mode._boardReturnOperation = {}; // nor under the return's gate
        mode.world.quiet = true;
        await vi.advanceTimersByTimeAsync(3000);
        expect(mode.deps.themeManager.releaseHeldTheme).not.toHaveBeenCalled();

        mode._boardReturnOperation = null;
        await vi.advanceTimersByTimeAsync(600);
        expect(mode.deps.themeManager.releaseHeldTheme).toHaveBeenCalledOnce();
        expect(build.stats).toMatchObject({ taken: 0, letGo: 1 });
        expect(build.phase).toBe('done');
        expect(vi.getTimerCount()).toBe(0);
    });

    it('is done when the build did not end held, or failed', async () => {
        const mode = fakeMode();
        const first = buildFor(mode);
        first.build.start();
        await vi.advanceTimersByTimeAsync(SHEET_DWELL_MS + 400);
        first.builds[0].settle(false); // refused, or stood down
        await vi.advanceTimersByTimeAsync(0);
        expect(first.build.phase).toBe('done');
        expect(first.build.stats).toMatchObject({ started: 1, held: 0 });

        const failing = new OdysseyJourneyThemeBuild(mode, 'koi-pond', 13, mode.session, {
            build: () => Promise.reject(new Error('device lost')),
        });
        failing.start();
        await vi.advanceTimersByTimeAsync(SHEET_DWELL_MS + 400);
        expect(failing.phase).toBe('done');
        expect(console.warn).toHaveBeenCalled();
        expect(vi.getTimerCount()).toBe(0);
    });

    it('stops for good, whatever a build in flight answers', async () => {
        const mode = fakeMode();
        const { build, builds } = buildFor(mode);
        build.start();
        await vi.advanceTimersByTimeAsync(SHEET_DWELL_MS + 400);
        build.stop();
        expect(build.stopped).toBe(true);
        builds[0].settle(true);
        await vi.advanceTimersByTimeAsync(5000);
        expect(build.phase).toBe('done');
        expect(build.stats.held).toBe(0);
        expect(vi.getTimerCount()).toBe(0);
    });

    it('builds through the theme manager by default', async () => {
        const mode = fakeMode();
        mode.deps.themeManager.buildThemeBehindActive.mockResolvedValue(true);
        const build = new OdysseyJourneyThemeBuild(mode, 'koi-pond', 13, mode.session);
        build.start();
        await vi.advanceTimersByTimeAsync(SHEET_DWELL_MS + 400);
        expect(mode.deps.themeManager.buildThemeBehindActive).toHaveBeenCalledOnce();
        const [themeName, conduct] = mode.deps.themeManager.buildThemeBehindActive.mock.calls[0];
        expect(themeName).toBe('koi-pond');
        expect(conduct.parkNow()).toBe(false);
        expect(conduct.standDown()).toBe(false);
        build.stop();
    });

    describe('begin and end', () => {
        it('puts a build on the mode for the next orb, replacing an earlier sheet\'s', () => {
            vi.stubGlobal('window', { location: { search: '' } });
            const mode = fakeMode();
            const first = beginOdysseyJourneyThemeBuild(mode, NEXT, mode.session);
            expect(first).toBeInstanceOf(OdysseyJourneyThemeBuild);
            expect(mode._journeyThemeBuild).toBe(first);
            expect(first).toMatchObject({ themeName: 'koi-pond', levelId: 13, phase: 'sheet' });

            const second = beginOdysseyJourneyThemeBuild(mode, { id: 14, theme: { primary: 'geode' } }, mode.session);
            expect(first?.stopped).toBe(true);
            expect(mode._journeyThemeBuild).toBe(second);
            // A theme the first holds is the theme manager's to take or let go, not ended here.
            expect(mode.deps.themeManager.releaseHeldTheme).not.toHaveBeenCalled();

            endOdysseyJourneyThemeBuild(mode);
            expect(second?.stopped).toBe(true);
            expect(mode._journeyThemeBuild).toBeNull();
            expect(mode.deps.themeManager.releaseHeldTheme).not.toHaveBeenCalled();
        });

        it('lets a held theme go when the mode itself is going', () => {
            vi.stubGlobal('window', { location: { search: '' } });
            const mode = fakeMode();
            beginOdysseyJourneyThemeBuild(mode, NEXT, mode.session);
            endOdysseyJourneyThemeBuild(mode, { letGo: true });
            expect(mode._journeyThemeBuild).toBeNull();
            expect(mode.deps.themeManager.releaseHeldTheme).toHaveBeenCalledOnce();
        });

        it('builds nothing with no destination theme, or a theme manager that cannot build behind play', () => {
            vi.stubGlobal('window', { location: { search: '' } });
            const mode = fakeMode();
            expect(beginOdysseyJourneyThemeBuild(mode, null, mode.session)).toBeNull();
            expect(beginOdysseyJourneyThemeBuild(mode, { id: 13 }, mode.session)).toBeNull();
            const bare = fakeMode({ deps: { themeManager: {} } });
            expect(beginOdysseyJourneyThemeBuild(bare, NEXT, bare.session)).toBeNull();
            expect(bare._journeyThemeBuild).toBeNull();
        });

        it('rolled back with ?journeyThemeBuild=0, builds nothing', async () => {
            vi.stubGlobal('window', { location: { search: '?journeyThemeBuild=0' } });
            const mode = fakeMode();
            expect(beginOdysseyJourneyThemeBuild(mode, NEXT, mode.session)).toBeNull();
            expect(mode._journeyThemeBuild).toBeNull();
            await vi.advanceTimersByTimeAsync(SHEET_DWELL_MS + 5000);
            expect(mode.deps.themeManager.buildThemeBehindActive).not.toHaveBeenCalled();
        });
    });
});
