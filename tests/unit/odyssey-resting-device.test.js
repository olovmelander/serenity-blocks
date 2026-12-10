// @ts-check
import {
    afterEach, beforeEach, describe, expect, it, vi,
} from 'vitest';
import {
    OdysseyRestingDevice, QUIET_DWELL_MS, SETTLE_MS, beginOdysseyRestingDevice, endOdysseyRestingDevice,
} from '../../src/ui/odyssey/odyssey-resting-device.js';
import {
    getThemeDeviceSpareStats, primeThemeDevice, resetThemeDeviceSpareForTests,
} from '../../src/rendering/theme-device-spare.js';
import { OdysseyPickedThemeBuild } from '../../src/ui/odyssey/odyssey-picked-theme-build.js';
import { OdysseyJourneyThemeBuild } from '../../src/ui/odyssey/odyssey-journey-theme-build.js';

/** An OdysseyMode-shaped object on the map, quiet unless told otherwise. */
function fakeMode(overrides = {}) {
    return {
        isActive: true,
        isInBoardView: true,
        isEnteringLevel: false,
        _boardReturnOperation: null,
        quiet: true,
        boardController: { isQuietForSpeculativeWork() { return true; } },
        ...overrides,
    };
}

function keeperFor(mode, { inHand = false, ...switches } = {}) {
    const state = {
        inHand, primed: 0, released: [], order: [],
    };
    mode.boardController = { isQuietForSpeculativeWork: () => mode.quiet === true };
    const keeper = new OdysseyRestingDevice(mode, {
        now: () => Date.now(),
        prime: () => {
            state.primed += 1;
            state.inHand = true;
            state.order.push(['device', Date.now()]);
        },
        inHand: () => state.inHand,
        release: (theme) => {
            state.released.push(theme);
            state.order.push(['theme', Date.now()]);
            return true;
        },
        ...switches,
    });
    return { keeper, state };
}

describe('Odyssey resting device', () => {
    beforeEach(() => {
        vi.useFakeTimers();
        resetThemeDeviceSpareForTests();
    });
    afterEach(() => {
        resetThemeDeviceSpareForTests();
        vi.unstubAllGlobals();
        vi.useRealTimers();
    });

    it('asks for a device once the map has been back and quiet long enough, and once only', async () => {
        const mode = fakeMode();
        const { keeper, state } = keeperFor(mode);
        keeper.start();
        await vi.advanceTimersByTimeAsync(SETTLE_MS - 100);
        expect(state.primed).toBe(0);
        await vi.advanceTimersByTimeAsync(700);
        expect(state.primed).toBe(1);
        await vi.advanceTimersByTimeAsync(10000);
        expect(state.primed).toBe(1);
        expect(state.released).toEqual([]);
        expect(keeper.stats).toEqual({ atRest: 1, atEntry: 0, letGo: 0 });
        keeper.stop();
    });

    it('lets a cleared orb\'s theme go first, and asks for the device after a quiet dwell of its own', async () => {
        const theme = { name: 'koi-pond' };
        const mode = fakeMode();
        const { keeper, state } = keeperFor(mode);
        const start = Date.now();
        keeper.start();
        keeper.clearedOrbLeft(theme);
        await vi.advanceTimersByTimeAsync(SETTLE_MS - 100);
        expect(state.order).toEqual([]);
        await vi.advanceTimersByTimeAsync(700);
        expect(state.released).toEqual([theme]);
        expect(state.primed).toBe(0); // never both on one frame of the map
        await vi.advanceTimersByTimeAsync(QUIET_DWELL_MS + 300);
        expect(state.primed).toBe(1);
        expect(state.order.map(([what]) => what)).toEqual(['theme', 'device']);
        expect(state.order[1][1] - state.order[0][1]).toBeGreaterThanOrEqual(QUIET_DWELL_MS);
        expect(state.order[0][1] - start).toBeGreaterThanOrEqual(SETTLE_MS);
        await vi.advanceTimersByTimeAsync(10000);
        expect(state.released).toHaveLength(1);
        expect(keeper.stats).toEqual({ atRest: 1, atEntry: 0, letGo: 1 });
        keeper.stop();
    });

    it('lets the theme go with a spare already in hand', async () => {
        const theme = { name: 'koi-pond' };
        const mode = fakeMode();
        const { keeper, state } = keeperFor(mode, { inHand: true });
        keeper.start();
        keeper.clearedOrbLeft(theme);
        await vi.advanceTimersByTimeAsync(SETTLE_MS + 600);
        expect(state.released).toEqual([theme]);
        expect(state.primed).toBe(0);
        keeper.stop();
    });

    it('leaves the theme to the next theme\'s start when an orb is entered before the map rested', async () => {
        const mode = fakeMode({ quiet: false });
        const { keeper, state } = keeperFor(mode);
        keeper.start();
        keeper.clearedOrbLeft({ name: 'koi-pond' });
        await vi.advanceTimersByTimeAsync(2000);
        expect(keeper.entryStarting()).toBe(true); // the device, at the click
        mode.quiet = true;
        await vi.advanceTimersByTimeAsync(20000);
        expect(state.released).toEqual([]);
        expect(keeper.stats).toEqual({ atRest: 0, atEntry: 1, letGo: 0 });
        keeper.stop();
    });

    it('holds no theme without one to hold, once stopped, or with the let-go rolled back', async () => {
        const mode = fakeMode();
        const { keeper } = keeperFor(mode);
        keeper.clearedOrbLeft(null);
        expect(keeper.themeToLetGo).toBeNull();
        keeper.clearedOrbLeft({ name: 'ocean' });
        keeper.stop();
        expect(keeper.themeToLetGo).toBeNull();
        keeper.clearedOrbLeft({ name: 'ocean' });
        expect(keeper.themeToLetGo).toBeNull();

        const rolledBack = keeperFor(fakeMode(), { letsThemesGo: false });
        rolledBack.keeper.start();
        rolledBack.keeper.clearedOrbLeft({ name: 'ocean' });
        await vi.advanceTimersByTimeAsync(20000);
        expect(rolledBack.state.released).toEqual([]);
        expect(rolledBack.state.primed).toBe(1);
        rolledBack.keeper.stop();
    });

    it('with the device rolled back, lets the theme go and asks for no device at all', async () => {
        const theme = { name: 'koi-pond' };
        const mode = fakeMode();
        const { keeper, state } = keeperFor(mode, { makesDevices: false });
        keeper.start();
        keeper.clearedOrbLeft(theme);
        await vi.advanceTimersByTimeAsync(20000);
        expect(state.released).toEqual([theme]);
        expect(state.primed).toBe(0);
        expect(keeper.entryStarting()).toBe(false);
        expect(state.primed).toBe(0);
        keeper.stop();
    });

    it('asks the theme manager to let go of that theme and no other', async () => {
        const theme = { name: 'koi-pond' };
        const releaseSuspendedTheme = vi.fn(() => true);
        const mode = fakeMode({ deps: { themeManager: { releaseSuspendedTheme } } });
        const keeper = new OdysseyRestingDevice(mode, { prime: () => {}, inHand: () => true });
        keeper.start();
        keeper.clearedOrbLeft(theme);
        await vi.advanceTimersByTimeAsync(SETTLE_MS + 600);
        expect(releaseSuspendedTheme).toHaveBeenCalledOnce();
        expect(releaseSuspendedTheme).toHaveBeenCalledWith(theme);
        expect(keeper.stats.letGo).toBe(1);
        keeper.stop();
    });

    it('starts the dwell again whenever the map stops being quiet', async () => {
        const mode = fakeMode();
        const { keeper, state } = keeperFor(mode);
        mode.quiet = false;
        keeper.start();
        await vi.advanceTimersByTimeAsync(SETTLE_MS + 2000); // back for long, never quiet
        expect(state.primed).toBe(0);
        mode.quiet = true;
        await vi.advanceTimersByTimeAsync(QUIET_DWELL_MS - 300);
        mode.quiet = false; // a glide, a scroll, a slow frame
        await vi.advanceTimersByTimeAsync(600);
        mode.quiet = true;
        await vi.advanceTimersByTimeAsync(QUIET_DWELL_MS - 300);
        expect(state.primed).toBe(0);
        await vi.advanceTimersByTimeAsync(800);
        expect(state.primed).toBe(1);
        keeper.stop();
    });

    it('counts the map\'s time back from a return, so the world\'s answer to a cleared orb plays out first', async () => {
        const mode = fakeMode({ isInBoardView: false }); // an orb is being played
        const { keeper, state } = keeperFor(mode);
        keeper.start();
        await vi.advanceTimersByTimeAsync(60000);
        mode.isInBoardView = true;
        mode._boardReturnOperation = {}; // the return: the gate shuts, the map comes back under it
        await vi.advanceTimersByTimeAsync(2000);
        mode._boardReturnOperation = null; // the gate has opened
        await vi.advanceTimersByTimeAsync(SETTLE_MS - 300);
        expect(state.primed).toBe(0);
        await vi.advanceTimersByTimeAsync(900);
        expect(state.primed).toBe(1);
        expect(keeper.stats).toEqual({ atRest: 1, atEntry: 0, letGo: 0 });
        keeper.stop();
    });

    it.each([
        ['an orb being entered', { isEnteringLevel: true }],
        ['a return in flight', { _boardReturnOperation: {} }],
        ['an orb being played', { isInBoardView: false }],
        ['a mode that is not active', { isActive: false }],
        ['a journey riding on', {
            _chapterFlowActive: true,
            _journeyFlowOperation: { cancelled: false, mapRequested: false },
        }],
    ])('asks for nothing during %s', async (_label, overrides) => {
        const mode = fakeMode(overrides);
        const { keeper, state } = keeperFor(mode);
        keeper.start();
        await vi.advanceTimersByTimeAsync(20000);
        expect(state.primed).toBe(0);
        keeper.stop();
    });

    it('asks for nothing while a spare is held or on its way, and again after it has been taken', async () => {
        const mode = fakeMode();
        const { keeper, state } = keeperFor(mode, { inHand: true });
        keeper.start();
        await vi.advanceTimersByTimeAsync(20000);
        expect(state.primed).toBe(0);
        state.inHand = false; // an orb's theme took it; the player is back on a quiet map
        await vi.advanceTimersByTimeAsync(1000 + QUIET_DWELL_MS + 500);
        expect(state.primed).toBe(1);
        keeper.stop();
    });

    it('asks at the entry when the map never rested, and not when a spare is in hand', async () => {
        const mode = fakeMode({ quiet: false });
        const { keeper, state } = keeperFor(mode);
        keeper.start();
        await vi.advanceTimersByTimeAsync(3000);
        expect(state.primed).toBe(0);
        expect(keeper.entryStarting()).toBe(true);
        expect(state.primed).toBe(1);
        expect(keeper.entryStarting()).toBe(false);
        expect(state.primed).toBe(1);
        expect(keeper.stats).toEqual({ atRest: 0, atEntry: 1, letGo: 0 });
        keeper.stop();
    });

    it('waits while the picked orb\'s theme is built behind the map, then takes a quiet dwell of its own', async () => {
        const mode = fakeMode();
        let busy = true;
        mode._pickedThemeBuild = { isBusy: () => busy, hasInHand: () => false };
        const { keeper, state } = keeperFor(mode);
        keeper.start();
        await vi.advanceTimersByTimeAsync(20000);
        expect(state.primed).toBe(0);
        busy = false;
        await vi.advanceTimersByTimeAsync(QUIET_DWELL_MS - 300);
        expect(state.primed).toBe(0);
        await vi.advanceTimersByTimeAsync(1000);
        expect(state.primed).toBe(1);
        expect(keeper.stats.atRest).toBe(1);
        keeper.stop();
    });

    it('asks for no device at the entry of an orb whose theme is built or being built behind the map', async () => {
        const mode = fakeMode({ quiet: false });
        mode._pickedThemeBuild = { isBusy: () => false, hasInHand: (name) => name === 'geode' };
        const { keeper, state } = keeperFor(mode);
        keeper.start();
        expect(keeper.entryStarting('geode')).toBe(false);
        expect(state.primed).toBe(0);
        expect(keeper.entryStarting('koi-pond')).toBe(true);
        expect(state.primed).toBe(1);
        expect(keeper.stats.atEntry).toBe(1);
        keeper.stop();
    });

    it('does nothing once stopped', async () => {
        const mode = fakeMode();
        const { keeper, state } = keeperFor(mode);
        keeper.start();
        keeper.stop();
        await vi.advanceTimersByTimeAsync(20000);
        expect(keeper.entryStarting()).toBe(false);
        expect(state.primed).toBe(0);
    });

    describe('with the spare module', () => {
        function installFakeGpu() {
            const devices = [];
            const adapter = {
                features: new Set(['core-features-and-limits']),
                requestDevice: vi.fn(async () => {
                    const device = { lost: new Promise(() => {}), destroy() {} };
                    devices.push(device);
                    return device;
                }),
            };
            vi.stubGlobal('navigator', { gpu: { requestAdapter: vi.fn(async () => adapter) } });
            return devices;
        }

        it('holds the spare so that it is still handed out, and makes the next one on a quiet map', async () => {
            vi.stubGlobal('window', { location: { search: '' } });
            const devices = installFakeGpu();
            const mode = fakeMode();
            beginOdysseyRestingDevice(mode);
            expect(getThemeDeviceSpareStats()).toMatchObject({ onHold: true, holdHandsOut: true });
            expect(devices).toHaveLength(0);
            await vi.advanceTimersByTimeAsync(SETTLE_MS + 500);
            expect(devices).toHaveLength(1);
            expect(getThemeDeviceSpareStats().held).toBe(true);
            await vi.advanceTimersByTimeAsync(20000);
            expect(devices).toHaveLength(1);
            endOdysseyRestingDevice(mode);
            expect(mode._restingDevice).toBeNull();
            expect(getThemeDeviceSpareStats()).toMatchObject({ onHold: false, holdHandsOut: false, held: true });
        });

        it('puts a builder for the picked orb\'s theme on the map, and takes it off again', async () => {
            vi.stubGlobal('window', { location: { search: '' } });
            installFakeGpu();
            const mode = fakeMode();
            beginOdysseyRestingDevice(mode);
            const first = mode._pickedThemeBuild;
            expect(first).toBeInstanceOf(OdysseyPickedThemeBuild);
            expect(first.stopped).toBe(false);
            beginOdysseyRestingDevice(mode); // begun twice: the first builder is stopped, not left running
            const second = mode._pickedThemeBuild;
            expect(first.stopped).toBe(true);
            expect(second).not.toBe(first);
            endOdysseyRestingDevice(mode);
            expect(second.stopped).toBe(true);
            expect(mode._pickedThemeBuild).toBeNull();
        });

        it('ends a completion sheet\'s build with the mode, and lets the theme it holds go', async () => {
            vi.stubGlobal('window', { location: { search: '' } });
            installFakeGpu();
            const releaseHeldTheme = vi.fn(() => true);
            const mode = fakeMode({ deps: { themeManager: { releaseHeldTheme } } });
            beginOdysseyRestingDevice(mode);
            const sheetBuild = new OdysseyJourneyThemeBuild(mode, 'geode', 13, {});
            mode._journeyThemeBuild = sheetBuild;
            endOdysseyRestingDevice(mode);
            expect(sheetBuild.stopped).toBe(true);
            expect(mode._journeyThemeBuild).toBeNull();
            expect(releaseHeldTheme).toHaveBeenCalledOnce(); // no entry is left to take it
        });

        it('with the picked orb\'s build rolled back, has no builder and keeps the keeper', async () => {
            vi.stubGlobal('window', { location: { search: '?pickedOrbThemeBuild=0' } });
            installFakeGpu();
            const mode = fakeMode();
            beginOdysseyRestingDevice(mode);
            expect(mode._pickedThemeBuild).toBeNull();
            expect(mode._restingDevice).toBeInstanceOf(OdysseyRestingDevice);
            expect(mode._restingDevice.entryStarting('geode')).toBe(true);
            endOdysseyRestingDevice(mode);
        });

        it('with the keeper rolled back whole, still builds the picked orb\'s theme behind the map', async () => {
            vi.stubGlobal('window', { location: { search: '?themeDeviceAtRest=0&clearedOrbThemeLetGo=0' } });
            installFakeGpu();
            const mode = fakeMode();
            beginOdysseyRestingDevice(mode);
            expect(mode._restingDevice ?? null).toBeNull();
            expect(mode._pickedThemeBuild).toBeInstanceOf(OdysseyPickedThemeBuild);
            endOdysseyRestingDevice(mode);
            expect(mode._pickedThemeBuild).toBeNull();
        });

        it('keeps a spare made on the menu for the first orb', async () => {
            vi.stubGlobal('window', { location: { search: '' } });
            const devices = installFakeGpu();
            await primeThemeDevice();
            const mode = fakeMode();
            beginOdysseyRestingDevice(mode);
            await vi.advanceTimersByTimeAsync(20000);
            expect(devices).toHaveLength(1);
            expect(mode._restingDevice.entryStarting()).toBe(false);
            endOdysseyRestingDevice(mode);
        });

        it('with the device rolled back, keeps the plain hold and still lets a cleared orb\'s theme go', async () => {
            vi.stubGlobal('window', { location: { search: '?themeDeviceAtRest=0' } });
            const devices = installFakeGpu();
            const releaseSuspendedTheme = vi.fn(() => true);
            const mode = fakeMode({ deps: { themeManager: { releaseSuspendedTheme } } });
            beginOdysseyRestingDevice(mode);
            expect(getThemeDeviceSpareStats()).toMatchObject({ onHold: true, holdHandsOut: false });
            mode._restingDevice.clearedOrbLeft({ name: 'koi-pond' });
            await vi.advanceTimersByTimeAsync(20000);
            expect(devices).toHaveLength(0);
            expect(releaseSuspendedTheme).toHaveBeenCalledOnce();
            expect(mode._restingDevice.entryStarting()).toBe(false);
            endOdysseyRestingDevice(mode);
            expect(getThemeDeviceSpareStats().onHold).toBe(false);
        });

        it('with the let-go rolled back, still makes the device at rest and lets no theme go', async () => {
            vi.stubGlobal('window', { location: { search: '?clearedOrbThemeLetGo=0' } });
            const devices = installFakeGpu();
            const releaseSuspendedTheme = vi.fn(() => true);
            const mode = fakeMode({ deps: { themeManager: { releaseSuspendedTheme } } });
            beginOdysseyRestingDevice(mode);
            mode._restingDevice.clearedOrbLeft({ name: 'koi-pond' });
            await vi.advanceTimersByTimeAsync(20000);
            expect(devices).toHaveLength(1);
            expect(releaseSuspendedTheme).not.toHaveBeenCalled();
            endOdysseyRestingDevice(mode);
        });

        it('rolled back whole, is the plain hold: nothing handed out, nothing asked for', async () => {
            vi.stubGlobal('window', { location: { search: '?themeDeviceAtRest=0&clearedOrbThemeLetGo=0' } });
            const devices = installFakeGpu();
            const mode = fakeMode();
            beginOdysseyRestingDevice(mode);
            expect(mode._restingDevice).toBeNull();
            expect(getThemeDeviceSpareStats()).toMatchObject({ onHold: true, holdHandsOut: false });
            await vi.advanceTimersByTimeAsync(20000);
            expect(devices).toHaveLength(0);
            endOdysseyRestingDevice(mode);
            expect(getThemeDeviceSpareStats().onHold).toBe(false);
        });
    });
});
