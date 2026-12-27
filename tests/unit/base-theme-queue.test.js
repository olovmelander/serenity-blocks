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
