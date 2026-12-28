import {
    afterEach, describe, expect, it, vi,
} from 'vitest';
import { MAX_FRAME_DELTA_MS, UnifiedMultiplayerLoop } from '../../src/core/multiplayer/unified-game-loop.js';

function setup(online = true) {
    vi.useFakeTimers();
    vi.spyOn(console, 'log').mockImplementation(() => {});
    const frames = [];
    vi.stubGlobal('requestAnimationFrame', (cb) => frames.push(cb));
    vi.stubGlobal('cancelAnimationFrame', vi.fn());
    const loop = new UnifiedMultiplayerLoop();
    loop.setNeverPause(online);
    const physics = [];
    const snapshots = [];
    loop.updatePlayers = (delta) => physics.push(delta);
    loop.onUpdate = (time, delta) => snapshots.push([time, delta]);
    loop.onRender = vi.fn();
    loop.onStatsUpdate = vi.fn();
    loop.start();
    return {
        loop, frames, physics, snapshots,
    };
}

afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
});

describe('online simulation when animation frames stop arriving', () => {
    it('advances boards and host updates during a render gap without manufacturing draws', () => {
        const {
            loop, frames, physics, snapshots,
        } = setup();
        vi.advanceTimersByTime(1000);
        const elapsed = physics.reduce((a, b) => a + b, 0);
        expect(elapsed).toBeGreaterThanOrEqual(950);
        expect(elapsed).toBeLessThanOrEqual(1000);
        expect(Math.max(...physics)).toBeLessThanOrEqual(85);
        expect(snapshots.map(([, delta]) => delta)).toEqual(physics);
        expect(snapshots.at(-1)[0]).toBe(elapsed);
        expect(loop.lastTime).toBe(0); // Presence monitors the last render.
        expect(loop.onRender).toHaveBeenCalledOnce();
        expect(loop.onStatsUpdate).toHaveBeenCalledOnce();
        expect(frames).toHaveLength(1);
        expect(loop.frameCount).toBe(1);
        const calls = physics.length;
        frames.shift()(elapsed - 10); // compositor timestamp predates a timer callback
        expect(physics).toHaveLength(calls);
        expect(snapshots).toHaveLength(calls);
        frames.shift()(1016);
        expect(physics.at(-1)).toBe(1016 - elapsed);
        expect(loop.rebasedMs || 0).toBe(0);
        loop.stop();
        expect(vi.getTimerCount()).toBe(0);
    });

    it.each([4, 7, 16, 33])('keeps ordinary %i ms frames as the only update source', (period) => {
        const { loop, frames, physics } = setup();
        for (let i = 1; i <= 100; i++) {
            vi.advanceTimersByTime(period);
            frames.shift()(i * period);
        }
        expect(physics).toEqual([0, ...Array(100).fill(period)]);
        loop.stop();
    });

    it('leaves offline play on its existing clock', () => {
        const { loop, frames, physics } = setup(false);
        vi.advanceTimersByTime(2000);
        expect(physics).toEqual([0]);
        frames.shift()(2000);
        expect(physics).toEqual([0, MAX_FRAME_DELTA_MS]);
        expect(loop.rebasedMs).toBe(2000 - MAX_FRAME_DELTA_MS);
        expect(vi.getTimerCount()).toBe(0);
        loop.stop();
    });

    it('rebases a real main-thread block when both timers and frames stall', () => {
        const { loop, frames, physics } = setup();
        const now = vi.spyOn(performance, 'now').mockReturnValue(2000);
        vi.advanceTimersByTime(100);
        expect(physics).toEqual([0, MAX_FRAME_DELTA_MS]);
        expect(loop.rebasedMs).toBe(2000 - MAX_FRAME_DELTA_MS);
        now.mockRestore();
        frames.shift()(2016);
        expect(physics.at(-1)).toBe(16);
        loop.stop();
    });

    it('keeps elapsed time continuous when returning control to frames alone', () => {
        const { loop, frames, physics } = setup();
        vi.advanceTimersByTime(120);
        loop.setNeverPause(false);
        frames.shift()(130);
        expect(physics.reduce((a, b) => a + b, 0)).toBe(130);
        loop.stop();
    });

    it('cannot keep advancing an old match or compete with the fixed driver', () => {
        const { loop, physics, snapshots } = setup();
        vi.advanceTimersByTime(120);
        expect(physics.length).toBeGreaterThan(1);
        loop.setExternalPlayerUpdate(true, 10);
        const n = physics.length;
        vi.advanceTimersByTime(100);
        expect(physics).toHaveLength(n);
        expect(snapshots).toHaveLength(n + 10);
        loop.setExternalPlayerUpdate(false);
        vi.advanceTimersByTime(120);
        expect(physics.length).toBeGreaterThan(n);
        loop.setNeverPause(false);
        expect(vi.getTimerCount()).toBe(0);
        loop.setNeverPause(true);
        expect(vi.getTimerCount()).toBe(1);
        loop.setGameOver();
        expect(vi.getTimerCount()).toBe(0);
        loop.stop();
    });

    it('ignores a queued frame from before a host promotion changed the clock', () => {
        const {
            loop, frames, physics, snapshots,
        } = setup();
        loop.setExternalPlayerUpdate(true, 16);
        vi.advanceTimersByTime(128);
        loop.setExternalPlayerUpdate(false);
        const ticks = snapshots.length;
        frames.shift()(80);
        vi.advanceTimersByTime(16);
        frames.shift()(144);
        expect(snapshots.slice(ticks)).toEqual([[144, 16]]);
        expect(physics).toEqual([0, 16]);
        loop.stop();
    });

    it('prevents a retired timeout from ticking the replacement round', () => {
        const schedule = vi.fn();
        const { loop, physics } = setup();
        loop.stop();
        vi.stubGlobal('setTimeout', schedule);
        loop.start();
        const callback = schedule.mock.calls[0]?.[0];
        expect(callback).toBeTypeOf('function');
        loop.stop();
        loop.start();
        vi.advanceTimersByTime(150);
        callback();
        expect(physics).toEqual([0, 0, 0]);
        expect(schedule).toHaveBeenCalledTimes(2);
        loop.stop();
    });
});
