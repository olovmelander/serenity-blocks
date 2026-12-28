import {
    afterEach, beforeEach, describe, expect, it, vi,
} from 'vitest';
import { eventBus, EVENTS } from '../../src/events/event-bus.js';
import { BaseTheme } from '../../src/themes/base-theme.js';
import { ThemeManager } from '../../src/themes/theme-manager.js';

class Scene extends BaseTheme {}

function fixture() {
    const theme = new Scene('busy');
    theme.isActive = true;
    theme._themeFpsCapEnabled = false;
    const render = vi.fn(function draw() { return this.name; });
    const renderAsync = vi.fn(async () => 'shown');
    const renderer = { name: 'first', render, renderAsync };
    theme.renderer = renderer;
    const rebuild = vi.fn();
    const manager = { activeTheme: theme, activateThemeInstance: rebuild };
    const check = () => ThemeManager.prototype._ensureThemeRendering.call(manager, theme, theme.name);
    return {
        theme, renderer, render, renderAsync, rebuild, check,
    };
}

describe('resuming a warm theme', () => {
    beforeEach(() => {
        vi.useFakeTimers();
        vi.stubGlobal('window', {});
        vi.stubGlobal('requestAnimationFrame', (fn) => setTimeout(fn, 16));
    });

    afterEach(() => {
        vi.useRealTimers();
        vi.unstubAllGlobals();
        vi.restoreAllMocks();
    });

    it('keeps a running scene when both its GPU submissions are still pending', async () => {
        const {
            theme, renderer, render, rebuild, check,
        } = fixture();
        const finish = [];
        const queue = {
            onSubmittedWorkDone: () => new Promise((resolve) => { finish.push(resolve); }),
        };
        renderer.backend = { device: { queue } };
        expect(theme.shouldRenderFrame()).toBe(true);
        await vi.advanceTimersByTimeAsync(16);
        expect(theme.shouldRenderFrame()).toBe(true);
        await vi.advanceTimersByTimeAsync(16);
        const verified = check();
        const loop = setInterval(() => {
            if (theme.shouldRenderFrame()) renderer.render();
        }, 16);
        await vi.advanceTimersByTimeAsync(1100);
        await verified;
        expect(rebuild).not.toHaveBeenCalled();
        expect(render).not.toHaveBeenCalled();
        finish.forEach((resolve) => resolve());
        await vi.advanceTimersByTimeAsync(16);
        clearInterval(loop);
        expect(render).toHaveBeenCalledTimes(1);
    });

    it('still rebuilds a stopped loop even if the previous frame was skipped', async () => {
        const { theme, rebuild, check } = fixture();
        window.isThemeCovered = true;
        expect(theme.shouldRenderFrame()).toBe(false);
        window.isThemeCovered = false;
        const verified = check();
        await vi.advanceTimersByTimeAsync(800);
        await verified;
        expect(rebuild).toHaveBeenCalledExactlyOnceWith(theme, 'busy', undefined);
    });

    it('gives the loop a chance to draw after a late first animation callback', async () => {
        const { renderer, rebuild, check } = fixture();
        vi.stubGlobal('requestAnimationFrame', (fn) => setTimeout(fn, 980));
        const verified = check();
        requestAnimationFrame(() => renderer.render());
        await vi.advanceTimersByTimeAsync(2000);
        await verified;
        expect(rebuild).not.toHaveBeenCalled();
    });

    it('leaves a replacement renderer and the original draw methods intact', async () => {
        const {
            theme, renderer, render, renderAsync, rebuild, check,
        } = fixture();
        const verified = check();
        theme.renderer = { render: vi.fn() };
        await vi.advanceTimersByTimeAsync(800);
        await verified;
        expect(rebuild).not.toHaveBeenCalled();
        expect(renderer.render).toBe(render);
        expect(renderer.renderAsync).toBe(renderAsync);
    });

    it('does not rebuild a newer lifecycle that inherited its draw methods', async () => {
        const {
            theme, renderer, render, rebuild, check,
        } = fixture();
        theme.renderer = Object.create(renderer);
        const verified = check();
        theme.lifecycleGeneration += 1;
        await vi.advanceTimersByTimeAsync(800);
        await verified;
        expect(rebuild).not.toHaveBeenCalled();
        expect(theme.renderer.render).toBe(render);
        expect(Object.hasOwn(theme.renderer, 'render')).toBe(false);
    });

    it('observes overlapping resumes without nesting draw wrappers or losing a later hook', async () => {
        const {
            renderer, render, rebuild, check,
        } = fixture();
        const first = check();
        const second = check();
        expect(renderer.render.call({ name: 'alternate' })).toBe('alternate');
        expect(await renderer.renderAsync()).toBe('shown');
        const hook = vi.fn();
        renderer.renderAsync = hook;
        await vi.advanceTimersByTimeAsync(800);
        await Promise.all([first, second]);
        expect(rebuild).not.toHaveBeenCalled();
        expect(renderer.render).toBe(render);
        expect(renderer.renderAsync).toBe(hook);
    });
});

describe('theme readiness during mode entry', () => {
    const changed = () => eventBus.emit(EVENTS.THEME_CHANGED, { themeName: 'busy' });
    const ready = (activeTheme = null) => ThemeManager.prototype.waitForThemeReady.call({ activeTheme }, 100);

    beforeEach(() => {
        vi.useFakeTimers();
        vi.stubGlobal('requestAnimationFrame', vi.fn((fn) => setTimeout(fn, 16)));
        vi.stubGlobal('cancelAnimationFrame', vi.fn(clearTimeout));
    });

    afterEach(() => {
        vi.useRealTimers();
        vi.unstubAllGlobals();
    });

    it.each(['before', 'listening', 'frame'])('retires a cancelled entry at %s', async (step) => {
        const listeners = eventBus.listenerCount(EVENTS.THEME_CHANGED);
        const controller = new AbortController();
        if (step === 'before') controller.abort();
        const entry = ThemeManager.prototype.waitForThemeReady.call({}, 6000, controller.signal);
        if (step === 'frame') changed();
        controller.abort();
        const left = [eventBus.listenerCount(EVENTS.THEME_CHANGED) - listeners, vi.getTimerCount()];
        await vi.advanceTimersByTimeAsync(6000);
        expect(left).toEqual([0, 0]);
        await expect(entry).resolves.toBe(false);
    });

    it('keeps the original deadline if the window stops painting after a theme change', async () => {
        const listeners = eventBus.listenerCount(EVENTS.THEME_CHANGED);
        const result = vi.fn();
        requestAnimationFrame.mockReturnValue(0);
        ready().then(result);
        await vi.advanceTimersByTimeAsync(95);
        changed();
        changed();
        expect(eventBus.listenerCount(EVENTS.THEME_CHANGED)).toBe(listeners);
        expect(requestAnimationFrame).toHaveBeenCalledOnce();
        await vi.advanceTimersByTimeAsync(4);
        expect(result).not.toHaveBeenCalled();
        await vi.advanceTimersByTimeAsync(1);
        expect(result).toHaveBeenCalledExactlyOnceWith(false);
        expect(cancelAnimationFrame).toHaveBeenCalledExactlyOnceWith(0);
        expect(vi.getTimerCount()).toBe(0);
    });

    it('waits for the first frame and clears the deadline on a normal entry', async () => {
        const result = vi.fn();
        ready().then(result);
        changed();
        await vi.advanceTimersByTimeAsync(15);
        expect(result).not.toHaveBeenCalled();
        await vi.advanceTimersByTimeAsync(1);
        expect(result).toHaveBeenCalledExactlyOnceWith(true);
        expect(cancelAnimationFrame).not.toHaveBeenCalled();
        expect(vi.getTimerCount()).toBe(0);
    });

    it('can finish without an animation frame API', async () => {
        vi.stubGlobal('requestAnimationFrame', undefined);
        const waiting = ready();
        changed();
        await expect(waiting).resolves.toBe(true);
        expect(vi.getTimerCount()).toBe(0);
    });

    it('ignores a change after timeout and does not delay an already active theme', async () => {
        const listeners = eventBus.listenerCount(EVENTS.THEME_CHANGED);
        const waiting = ready();
        await vi.advanceTimersByTimeAsync(100);
        await expect(waiting).resolves.toBe(false);
        changed();
        await expect(ready({ isActive: true })).resolves.toBe(true);
        expect(requestAnimationFrame).not.toHaveBeenCalled();
        expect(eventBus.listenerCount(EVENTS.THEME_CHANGED)).toBe(listeners);
        expect(vi.getTimerCount()).toBe(0);
    });
});
