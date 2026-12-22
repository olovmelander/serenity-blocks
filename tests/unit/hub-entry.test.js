import {
    afterEach, describe, expect, it, vi,
} from 'vitest';
import { prepareMenuHub, warmOutsideHub } from '../../src/utils/startup-warm.js';
import { PlaybackControls } from '../../src/ui/playback-controls.js';
import { ThemesTab } from '../../src/ui/serenity-hub/ThemesTab.js';

afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
});

function startup() {
    vi.useFakeTimers();
    const events = new EventTarget();
    const app = {
        serenityHub: { isOpen: true },
        cleanupHandlers: [],
        warmInitialThemeForFirstEntry: vi.fn(),
        gameModeManager: { getCurrentModeId: () => null },
    };
    const show = (visible) => {
        app.serenityHub.isOpen = visible;
        events.dispatchEvent(Object.assign(new Event('serenityHubVisibilityChange'), { detail: { visible } }));
    };
    return { events, app, show };
}

describe('Hub first entry', () => {
    it('lets a click or mode switch win while the Hub module is in flight', async () => {
        let inMenu = true;
        const doc = { body: { classList: { contains: () => inMenu } } };
        const hub = { isOpen: false, prepareWorlds: vi.fn() };
        const app = { initializeGlobalSerenityHub: vi.fn(async () => hub) };
        const opening = prepareMenuHub(app, doc);
        hub.isOpen = true;
        await opening;
        hub.isOpen = false;
        const switching = prepareMenuHub(app, doc);
        inMenu = false;
        await switching;
        await prepareMenuHub(app, doc);
        expect(app.initializeGlobalSerenityHub).toHaveBeenCalledTimes(2);
        expect(hub.prepareWorlds).not.toHaveBeenCalled();
        inMenu = true;
        await prepareMenuHub(app, doc);
        expect(hub.prepareWorlds).toHaveBeenCalledOnce();
        app.isCleaningUp = true;
        await prepareMenuHub(app, doc);
        expect(app.initializeGlobalSerenityHub).toHaveBeenCalledTimes(3);
    });

    it('preserves normal theme warmup when the menu is idle', () => {
        const { app, events } = startup();
        app.serenityHub = null;
        warmOutsideHub(app, events);
        expect(app.warmInitialThemeForFirstEntry).toHaveBeenCalledOnce();
        expect(app.cleanupHandlers).toHaveLength(0);
    });

    it('yields the renderer across quick close and reopen and resumes once during menu idle', () => {
        const { app, events, show } = startup();
        warmOutsideHub(app, events);
        vi.advanceTimersByTime(9000);
        show(false);
        vi.advanceTimersByTime(700);
        show(true);
        vi.advanceTimersByTime(4000);
        expect(app.warmInitialThemeForFirstEntry).not.toHaveBeenCalled();
        show(false);
        vi.advanceTimersByTime(2000);
        show(true);
        show(false);
        vi.advanceTimersByTime(2000);
        expect(app.warmInitialThemeForFirstEntry).toHaveBeenCalledOnce();
    });

    it('allows a quick reopen even if startup hits its timer while the Hub is closed', () => {
        const { app, events, show } = startup();
        show(false);
        app.serenityHub.lastClosedAt = performance.now();
        vi.advanceTimersByTime(600);
        warmOutsideHub(app, events);
        vi.advanceTimersByTime(400);
        show(true);
        vi.advanceTimersByTime(4000);
        expect(app.warmInitialThemeForFirstEntry).not.toHaveBeenCalled();
        show(false);
        vi.advanceTimersByTime(1800);
        expect(app.warmInitialThemeForFirstEntry).toHaveBeenCalledOnce();
    });

    it('leaves a new mode in charge of loading its own world', () => {
        const { app, events, show } = startup();
        warmOutsideHub(app, events);
        show(false);
        app.gameModeManager.getCurrentModeId = () => 'odyssey';
        vi.advanceTimersByTime(4000);
        expect(app.warmInitialThemeForFirstEntry).not.toHaveBeenCalled();
    });

    it('cancels the pending build and its listener on teardown', () => {
        const { app, events, show } = startup();
        warmOutsideHub(app, events);
        show(false);
        app.cleanupHandlers.forEach((cleanup) => cleanup());
        show(false);
        vi.runAllTimers();
        expect(app.warmInitialThemeForFirstEntry).not.toHaveBeenCalled();
    });

    it('observes whole cards on packaged desktop without measuring or decoding the entire shelf', () => {
        vi.stubGlobal('window', { desktopRuntimeConfig: { isElectron: true, isPackaged: true } });
        const scroll = {};
        const measure = vi.fn();
        const icons = Array.from({ length: 63 }, () => ({ dataset: {} }));
        icons[0].dataset.iconLoaded = 'true';
        const cards = icons.map((icon) => ({
            querySelectorAll: () => [icon],
            getBoundingClientRect: measure,
        }));
        cards[5].hidden = true;
        const loadCardImage = vi.fn();
        const tab = Object.assign(Object.create(ThemesTab.prototype), {
            active: true,
            iconBatchFrame: null,
            hub: { getScrollContainer: () => scroll },
            themeCardElements: new Map(cards.entries()),
            loadCardImage,
        });
        vi.stubGlobal('IntersectionObserver', class {
            constructor(callback, options) {
                this.observe = vi.fn();
                this.disconnect = vi.fn();
                this.unobserve = vi.fn();
                this.deliver = (index) => callback([{ target: cards[index], isIntersecting: true }], this);
                expect(options.root).toBe(scroll);
            }
        });
        tab.hydrateVisibleThemeCardIcons();
        const first = tab.iconObserver;
        expect(first.observe).toHaveBeenCalledTimes(61);
        expect(first.observe).toHaveBeenCalledWith(cards[62]);
        expect(measure).not.toHaveBeenCalled();
        expect(loadCardImage).not.toHaveBeenCalled();
        first.deliver(62);
        expect(loadCardImage).toHaveBeenCalledWith(icons[62], { prepare: true });
        expect(first.unobserve).toHaveBeenCalledWith(cards[62]);
        tab.hydrateVisibleThemeCardIcons();
        expect(first.disconnect).toHaveBeenCalled();
        first.deliver(2);
        tab.active = false;
        tab.iconObserver.deliver(7);
        expect(loadCardImage).toHaveBeenCalledOnce();
    });

    it('marks replay visibility independently of inline style changes', () => {
        const container = { style: {}, setAttribute: vi.fn(), removeAttribute: vi.fn() };
        const controls = Object.assign(Object.create(PlaybackControls.prototype), {
            container, startUpdateLoop: vi.fn(), stopUpdateLoop: vi.fn(), updateUI: vi.fn(),
            attachPad: vi.fn(), detachPad: vi.fn(),
        });
        controls.show();
        expect(container.setAttribute).toHaveBeenCalledWith('data-replay-open', '');
        expect(controls.isShown()).toBe(true);
        controls.hide();
        expect(container.removeAttribute).toHaveBeenCalledWith('data-replay-open');
        expect(controls.isShown()).toBe(false);
    });

    it('only prepares the first six thumbnails without a viewport observer', () => {
        const tab = Object.assign(Object.create(ThemesTab.prototype), {
            loadCardImage: vi.fn(),
            themeCardElements: new Map(Array.from({ length: 63 }, (_, i) => [i, { querySelectorAll: () => [i] }])),
        });
        tab.prepareFirstRows();
        expect(tab.loadCardImage.mock.calls.map(([id]) => id)).toEqual([0, 1, 2, 3, 4, 5]);
        tab.destroyed = true;
        tab.prepareFirstRows();
        expect(tab.loadCardImage).toHaveBeenCalledTimes(6);
    });

    it('prepares other first-page thumbnails once and ignores callbacks after activation', () => {
        let deliver;
        const observe = vi.fn();
        const disconnect = vi.fn();
        vi.stubGlobal('document', { hidden: false });
        vi.stubGlobal('IntersectionObserver', class {
            constructor(callback) {
                this.observe = observe;
                this.disconnect = disconnect;
                deliver = (entries) => callback(entries, this);
            }
        });
        const tab = Object.assign(Object.create(ThemesTab.prototype), {
            hub: { getScrollContainer: () => ({}) },
            loadCardImage: vi.fn(),
            themeCardElements: new Map(Array.from({ length: 63 }, (_, i) => [i, { querySelectorAll: () => [i] }])),
        });
        tab.prepareFirstRows();
        expect(observe).toHaveBeenCalledTimes(12);
        deliver([{ target: 6, isIntersecting: true }, { target: 7, isIntersecting: false }]);
        expect(disconnect).toHaveBeenCalledOnce();
        expect(tab.iconObserver).toBeNull();
        tab.active = true;
        deliver([{ target: 7, isIntersecting: true }]);
        expect(tab.loadCardImage.mock.calls.map(([id]) => id)).toEqual([0, 1, 2, 3, 4, 5, 6]);
    });
});
