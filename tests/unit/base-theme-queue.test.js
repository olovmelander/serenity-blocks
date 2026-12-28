import {
    afterEach, beforeEach, describe, expect, it, vi,
} from 'vitest';
import { BaseTheme } from '../../src/themes/base-theme.js';

class Scene extends BaseTheme {}

function withQueue(onSubmittedWorkDone) {
    const theme = new Scene('queue-test');
    theme._themeFpsCapEnabled = false;
    theme.renderer = { backend: { device: { queue: { onSubmittedWorkDone } } } };
    return theme;
}

async function expectFrames(theme, count) {
    expect(theme.shouldRenderFrame()).toBe(true);
    // Let the post-draw microtask run between animation callbacks.
    await Promise.resolve();
    if (count > 1) await expectFrames(theme, count - 1);
}

describe('WebGPU theme submission', () => {
    beforeEach(() => {
        vi.stubGlobal('window', {});
    });

    afterEach(() => {
        vi.unstubAllGlobals();
        vi.restoreAllMocks();
    });

    it('bounds unfinished frames while a hidden theme warms, then draws as soon as one finishes', async () => {
        const finish = [];
        const fence = vi.fn(() => new Promise((resolve) => { finish.push(resolve); }));
        const theme = withQueue(fence);
        theme._prewarmHidden = true;
        expect(theme.shouldRenderFrame()).toBe(true);
        // The same render can consult the gate twice. The GPU check follows the draw.
        expect(theme.shouldRenderFrame()).toBe(true);
        expect(fence).not.toHaveBeenCalled();
        await Promise.resolve();
        expect(fence).toHaveBeenCalledTimes(1);
        expect(theme.shouldRenderFrame()).toBe(true);
        await Promise.resolve();
        for (let frame = 0; frame < 60; frame++) expect(theme.shouldRenderFrame()).toBe(false);
        expect(fence).toHaveBeenCalledTimes(2);
        finish[0]();
        await Promise.resolve();
        expect(theme.shouldRenderFrame()).toBe(true);
        await Promise.resolve();
        expect(fence).toHaveBeenCalledTimes(3);
        expect(theme.shouldRenderFrame()).toBe(false);
        finish[1]();
        finish[2]();
    });

    it('drains a backed-up queue and restores overlap only once it catches up', async () => {
        let now = 0;
        vi.spyOn(performance, 'now').mockImplementation(() => now);
        const finish = [];
        const theme = withQueue(() => new Promise((resolve) => { finish.push(resolve); }));
        await expectFrames(theme, 2);
        now = 250;
        finish.shift()();
        await Promise.resolve();
        expect(theme.shouldRenderFrame()).toBe(false);
        finish.shift()();
        await Promise.resolve();

        await expectFrames(theme, 1);
        expect(theme.shouldRenderFrame()).toBe(false);
        now += 81;
        finish.shift()();
        await Promise.resolve();
        await expectFrames(theme, 1);
        expect(theme.shouldRenderFrame()).toBe(false);
        now += 80;
        finish.shift()();
        await Promise.resolve();
        await expectFrames(theme, 2);
        expect(theme.shouldRenderFrame()).toBe(false);
        finish.forEach((resolve) => resolve());
    });

    it('shares slow completion evidence only with themes using the same queue', async () => {
        const time = vi.spyOn(performance, 'now').mockReturnValue(0);
        const finish = [];
        const fence = () => new Promise((resolve) => { finish.push(resolve); });
        const first = withQueue(fence);
        const next = withQueue(fence);
        const replacement = next.renderer;
        await expectFrames(first, 1);
        time.mockReturnValue(9000);
        finish.shift()();
        await Promise.resolve();
        next.renderer = first.renderer;
        await expectFrames(next, 1);
        expect(first.shouldRenderFrame()).toBe(false);
        next.renderer = replacement;
        await expectFrames(next, 2);
        finish.forEach((resolve) => resolve());
    });

    it('does not restrict ordinary frames after a rejected completion or a shorter wait', async () => {
        const time = vi.spyOn(performance, 'now').mockReturnValue(0);
        const finish = [];
        const theme = withQueue(() => new Promise((resolve, reject) => { finish.push({ resolve, reject }); }));
        await expectFrames(theme, 2);
        time.mockReturnValue(249);
        finish.shift().resolve();
        await Promise.resolve();
        await expectFrames(theme, 1);
        time.mockReturnValue(2000);
        finish.shift().reject(new Error('device retired'));
        await Promise.resolve();
        await expectFrames(theme, 1);
        expect(theme.shouldRenderFrame()).toBe(false);
        finish.forEach(({ resolve }) => resolve());
    });

    it('keeps frame budgets with the device queue through a theme switch or device replacement', async () => {
        const fence = vi.fn(() => new Promise(() => {}));
        const first = withQueue(fence);
        const second = withQueue(fence);
        const replacement = second.renderer;
        second.renderer = first.renderer;
        expect(first.shouldRenderFrame()).toBe(true);
        await Promise.resolve();
        expect(second.shouldRenderFrame()).toBe(true);
        await Promise.resolve();
        expect(first.shouldRenderFrame()).toBe(false);
        expect(second.shouldRenderFrame()).toBe(false);
        second.renderer = replacement;
        expect(second.shouldRenderFrame()).toBe(true);
        await Promise.resolve();
        expect(first.shouldRenderFrame()).toBe(false);
    });

    it.each(['throw', 'reject'])('tolerates a retired device on completion (%s)', async (kind) => {
        const theme = withQueue(() => {
            if (kind === 'throw') throw new Error('device retired');
            return Promise.reject(new Error('device lost'));
        });
        await expectFrames(theme, 6);
    });

    it('avoids checks on skipped frames and never holds back a ready device', async () => {
        const fence = vi.fn(async () => {});
        const theme = withQueue(fence);
        window.isRenderingPaused = true;
        expect(theme.shouldRenderFrame()).toBe(false);
        await Promise.resolve();
        expect(fence).not.toHaveBeenCalled();
        window.isRenderingPaused = false;
        await expectFrames(theme, 100);
        expect(fence).toHaveBeenCalledTimes(100);
        theme.renderer = { backend: { isWebGLBackend: true } };
        for (let i = 0; i < 5; i++) expect(theme.shouldRenderFrame()).toBe(true);
        await Promise.resolve();
        expect(fence).toHaveBeenCalledTimes(100);
    });
});
