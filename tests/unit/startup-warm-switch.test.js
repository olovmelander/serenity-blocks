import {
    afterEach, describe, expect, it, vi,
} from 'vitest';
import { warmOutsideHub } from '../../src/utils/startup-warm.js';

afterEach(() => vi.useRealTimers());

function switchingMenu() {
    vi.useFakeTimers();
    const events = new EventTarget();
    let finish;
    const app = {
        serenityHub: { isOpen: false },
        cleanupHandlers: [],
        warmInitialThemeForFirstEntry: vi.fn(),
        gameModeManager: { getCurrentModeId: () => null },
        themeManager: {
            themesSuspended: true,
            prewarmCancelGeneration: 0,
            switchDrainPromise: new Promise((resolve) => { finish = resolve; }),
        },
    };
    const warm = warmOutsideHub(app, events);
    return {
        app, events, finish, warm,
    };
}

describe('menu warmup during a theme switch', () => {
    it('warms once after the first theme switch when both idle tasks ran together', async () => {
        const { app, finish, warm } = switchingMenu();
        await vi.advanceTimersByTimeAsync(500);
        expect(app.warmInitialThemeForFirstEntry).not.toHaveBeenCalled();
        finish();
        await warm;
        expect(app.warmInitialThemeForFirstEntry).toHaveBeenCalledOnce();
    });

    it.each([
        ['cleanup', (app) => { app.isCleaningUp = true; }],
        ['disposed', (app) => { app.themeManager.isDisposed = true; }],
        ['replacement', (app) => { app.themeManager = {}; }],
        ['live theme', (app) => { app.themeManager.themesSuspended = false; }],
        ['mode entry', (app) => { app.gameModeManager.getCurrentModeId = () => 'online-multiplayer'; }],
        ['cancelled warm', (app) => { app.themeManager.prewarmCancelGeneration += 1; }],
    ])('leaves a late initial theme alone after %s', async (_, change) => {
        const { app, finish, warm } = switchingMenu();
        change(app);
        finish();
        await warm;
        expect(app.warmInitialThemeForFirstEntry).not.toHaveBeenCalled();
    });

    it('respects a Hub visit that starts while the initial theme is still loading', async () => {
        const {
            app, events, finish, warm,
        } = switchingMenu();
        app.serenityHub.isOpen = true;
        finish();
        await warm;
        expect(app.warmInitialThemeForFirstEntry).not.toHaveBeenCalled();
        app.serenityHub.isOpen = false;
        events.dispatchEvent(Object.assign(new Event('serenityHubVisibilityChange'), { detail: { visible: false } }));
        await vi.advanceTimersByTimeAsync(1799);
        expect(app.warmInitialThemeForFirstEntry).not.toHaveBeenCalled();
        await vi.advanceTimersByTimeAsync(1);
        expect(app.warmInitialThemeForFirstEntry).toHaveBeenCalledOnce();
    });
});
