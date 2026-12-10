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

function keeperFor(mode, { inHand = false } = {}) {
    const state = { inHand, primed: 0 };
    mode.boardController = { isQuietForSpeculativeWork: () => mode.quiet === true };
    const keeper = new OdysseyRestingDevice(mode, {
        now: () => Date.now(),
        prime: () => { state.primed += 1; state.inHand = true; },
        inHand: () => state.inHand,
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
        expect(keeper.stats).toEqual({ atRest: 1, atEntry: 0 });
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
        expect(keeper.stats).toEqual({ atRest: 1, atEntry: 0 });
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
        expect(keeper.stats).toEqual({ atRest: 0, atEntry: 1 });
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

        it('rolled back, is the plain hold: nothing handed out, nothing asked for', async () => {
            vi.stubGlobal('window', { location: { search: '?themeDeviceAtRest=0' } });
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
