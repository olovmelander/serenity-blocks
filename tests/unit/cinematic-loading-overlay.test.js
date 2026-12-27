import {
    afterEach,
    beforeEach,
    describe,
    expect,
    it,
    vi,
} from 'vitest';
import { LocalMultiplayerMode } from '../../src/core/game-modes/LocalMultiplayerMode.js';
import { OdysseyMode } from '../../src/core/game-modes/OdysseyMode.js';
import {
    MODE_LOADING_STEPS,
    showCinematicLoadingOverlay,
    dismissCinematicLoadingOverlay,
    setCinematicLoadingOverlayBuilding,
    setCinematicLoadingProgress,
    waitForCinematicLoadingOverlayPresented,
    transitionCinematicLoadingOverlayToCountdown,
} from '../../src/ui/cinematic-loading-overlay.js';

vi.mock('../../src/rendering/phaser/board-juice.js', () => ({ BoardJuice: vi.fn() }));
vi.mock('phaser', () => ({ default: {} }));

function matchesSelector(element, selector) {
    if (selector === 'img') return element.tagName === 'IMG';
    if (selector.startsWith('#')) {
        return element.id === selector.slice(1);
    }

    const dataRoleMatch = selector.match(/^\[data-cinematic-role="([^"]+)"\]$/);
    if (dataRoleMatch) {
        return element.dataset.cinematicRole === dataRoleMatch[1];
    }

    return false;
}

function collectMatches(root, selector, results = []) {
    for (const child of root.children) {
        if (matchesSelector(child, selector)) {
            results.push(child);
        }

        collectMatches(child, selector, results);
    }

    return results;
}

function createDomHarness() {
    const elementsById = new Map();
    let documentRef = null;

    const registerTree = (node) => {
        if (node.id) {
            elementsById.set(node.id, node);
        }

        node.children.forEach((child) => registerTree(child));
    };

    const unregisterTree = (node) => {
        if (node.id) {
            elementsById.delete(node.id);
        }

        node.children.forEach((child) => unregisterTree(child));
    };

    const createElement = (tagName) => {
        const element = {
            tagName: tagName.toUpperCase(),
            ownerDocument: null,
            children: [],
            parentNode: null,
            style: {
                setProperty(name, value) { this[name] = value; },
            },
            dataset: {},
            attributes: {},
            className: '',
            id: '',
            textContent: '',
            setAttribute(name, value) {
                this.attributes[name] = String(value);
            },
            replaceChildren(...nodes) {
                [...this.children].forEach((child) => this.removeChild(child));
                nodes.forEach((node) => this.appendChild(node));
            },
            appendChild(child) {
                if (child.parentNode) {
                    child.parentNode.removeChild(child);
                }

                child.parentNode = this;
                child.ownerDocument = documentRef;
                this.children.push(child);
                registerTree(child);
                return child;
            },
            insertBefore(child, referenceNode) {
                if (!referenceNode) {
                    return this.appendChild(child);
                }

                if (child.parentNode) {
                    child.parentNode.removeChild(child);
                }

                const index = this.children.indexOf(referenceNode);
                if (index === -1) {
                    return this.appendChild(child);
                }

                child.parentNode = this;
                child.ownerDocument = documentRef;
                this.children.splice(index, 0, child);
                registerTree(child);
                return child;
            },
            removeChild(child) {
                const index = this.children.indexOf(child);
                if (index >= 0) {
                    this.children.splice(index, 1);
                    unregisterTree(child);
                    child.parentNode = null;
                }
                return child;
            },
            remove() {
                this.parentNode?.removeChild?.(this);
            },
            querySelector(selector) {
                return collectMatches(this, selector)[0] || null;
            },
            querySelectorAll(selector) {
                return collectMatches(this, selector);
            },
        };

        Object.defineProperty(element, 'isConnected', {
            get() {
                return !!this.parentNode;
            },
        });

        return element;
    };

    const document = {
        createElement(tagName) {
            const element = createElement(tagName);
            element.ownerDocument = document;
            return element;
        },
        getElementById(id) {
            return elementsById.get(id) || null;
        },
        querySelector(selector) {
            return document.body.querySelector(selector) || document.head.querySelector(selector);
        },
        querySelectorAll(selector) {
            return [
                ...document.body.querySelectorAll(selector),
                ...document.head.querySelectorAll(selector),
            ];
        },
    };
    documentRef = document;

    document.body = createElement('body');
    document.body.ownerDocument = document;
    document.head = createElement('head');
    document.head.ownerDocument = document;

    const window = {
        document,
        setTimeout,
        clearTimeout,
    };

    return {
        document,
        window,
    };
}

function createAnimationFrameHarness() {
    const queue = [];

    return {
        raf: vi.fn((callback) => {
            queue.push(callback);
            return queue.length;
        }),
        flush(limit = 24) {
            let remaining = limit;

            while (queue.length > 0 && remaining > 0) {
                const callback = queue.shift();
                callback(0);
                remaining -= 1;
            }

            if (queue.length > 0) {
                throw new Error('Animation frame queue did not settle');
            }
        },
    };
}

function getCountdownNodes() {
    const overlay = document.getElementById('cinematic-loading-overlay');

    return {
        overlay,
        backdrop: overlay?.querySelector('[data-cinematic-role="backdrop"]') || null,
        layer: overlay?.querySelector('[data-cinematic-role="countdown-layer"]') || null,
        text: overlay?.querySelector('[data-cinematic-role="countdown-text"]') || null,
    };
}

/** The meter the countdown draws in its text node: the spoken count and each cell's state. */
function readMeter(text) {
    const [spoken, meter] = text.children;
    return {
        spoken: spoken?.className === 'sb-sr-only' ? spoken.textContent : null,
        hidden: meter?.attributes['aria-hidden'],
        cells: (meter?.children || []).map((cell) => `${cell.textContent || '·'}:${cell.dataset.state}`).join(' '),
        current: (meter?.children || []).find((cell) => cell.dataset.state === 'current') || null,
    };
}

describe('cinematic loading overlay countdown', () => {
    let dom = null;
    let animationFrames = null;

    beforeEach(() => {
        vi.useFakeTimers();
        dom = createDomHarness();
        animationFrames = createAnimationFrameHarness();

        dom.window.requestAnimationFrame = animationFrames.raf;

        vi.stubGlobal('window', dom.window);
        vi.stubGlobal('document', dom.document);
        vi.stubGlobal('requestAnimationFrame', animationFrames.raf);
    });

    afterEach(() => {
        dom = null;
        animationFrames = null;
        vi.useRealTimers();
        vi.unstubAllGlobals();
        vi.restoreAllMocks();
    });

    it('presents an opaque cover before allowing heavy mode setup to proceed', async () => {
        showCinematicLoadingOverlay('INFINITY');
        const overlay = document.getElementById('cinematic-loading-overlay');
        expect(overlay.style.opacity).toBe('1');
        expect(overlay.ariaLabel).toBe('Loading INFINITY');
        const ready = vi.fn();
        const presented = waitForCinematicLoadingOverlayPresented().then(ready);
        await vi.advanceTimersByTimeAsync(0);
        animationFrames.flush();
        expect(ready).not.toHaveBeenCalled();
        await vi.advanceTimersByTimeAsync(1);
        await presented;
        expect(ready).toHaveBeenCalledOnce();
        expect(vi.getTimerCount()).toBe(0);
        // Painted: the progress line's first milestone.
        expect(overlay.dataset.progress).toBe(MODE_LOADING_STEPS.presented.toFixed(3));
    });

    it('decodes new mode lettering before presenting its animation and allowing mode setup', async () => {
        showCinematicLoadingOverlay('SINGLE PLAYER');
        const lettering = document.querySelector('[data-cinematic-role="title"]').children[0];
        let finishDecode;
        lettering.decode = vi.fn(() => new Promise((resolve) => { finishDecode = resolve; }));
        const ready = vi.fn();
        const presented = waitForCinematicLoadingOverlayPresented().then(ready);
        await vi.advanceTimersByTimeAsync(100);
        expect(ready).not.toHaveBeenCalled();
        expect(animationFrames.raf).not.toHaveBeenCalled();
        finishDecode();
        await vi.advanceTimersByTimeAsync(0);
        animationFrames.flush();
        await vi.advanceTimersByTimeAsync(1);
        await presented;
        expect(ready).toHaveBeenCalledOnce();
        expect(vi.getTimerCount()).toBe(0);
    });

    it('bounds an unavailable image decode so loading can still finish', async () => {
        showCinematicLoadingOverlay('INFINITY');
        const lettering = document.querySelector('[data-cinematic-role="title"]').children[0];
        lettering.decode = vi.fn(() => new Promise(() => {}));
        const presented = waitForCinematicLoadingOverlayPresented();
        await vi.advanceTimersByTimeAsync(1000);
        await expect(presented).resolves.toBeUndefined();
        expect(vi.getTimerCount()).toBe(0);
    });

    it('still presents the cover if an artwork resource fails to decode', async () => {
        showCinematicLoadingOverlay('INFINITY');
        const lettering = document.querySelector('[data-cinematic-role="title"]').children[0];
        lettering.decode = vi.fn(() => Promise.reject(new Error('missing image')));
        const presented = waitForCinematicLoadingOverlayPresented();
        await vi.advanceTimersByTimeAsync(0);
        animationFrames.flush();
        await vi.advanceTimersByTimeAsync(1);
        await expect(presented).resolves.toBeUndefined();
        expect(vi.getTimerCount()).toBe(0);
    });

    it('keeps loading feedback visible and running during a cold build', () => {
        showCinematicLoadingOverlay('SINGLE PLAYER');
        setCinematicLoadingOverlayBuilding(true);
        const overlay = document.getElementById('cinematic-loading-overlay');
        const loading = overlay.querySelector('[data-cinematic-role="loading"]');
        const title = overlay.querySelector('[data-cinematic-role="title"]');
        expect(overlay.dataset.building).toBe('true');
        expect(loading.style.opacity).not.toBe('0');
        expect(title.style.animationPlayState).not.toBe('paused');
        // The boot loading screen's language: a guide to breathe by and a progress line.
        const [guide, line] = loading.children;
        expect(guide.className).toContain('sb-breath-guide');
        expect(guide.children.map((word) => word.textContent))
            .toEqual(['Breathe in', 'Breathe out', 'Preparing your space']);
        expect(line.dataset.cinematicRole).toBe('progress');
        expect(line.className).toContain('sb-progress-line');
        setCinematicLoadingOverlayBuilding(false);
        expect(overlay.dataset.building).toBe('false');
    });

    it('paints the opening world behind the name, in the shared loading language', () => {
        showCinematicLoadingOverlay('INFINITY');
        const overlay = document.getElementById('cinematic-loading-overlay');
        const backdrop = overlay.querySelector('[data-cinematic-role="backdrop"]');
        const sky = overlay.querySelector('[data-cinematic-role="stars"]');
        expect(backdrop.children[0].className).toContain('sb-void-light');
        expect(sky.children.map((child) => child.className).join(' '))
            .toMatch(/sb-starfield sb-void-stars.*sb-void-motes/);
        expect(sky.children[1].children).toHaveLength(2); // two depths of motes
        const content = overlay.querySelector('[data-cinematic-role="content"]');
        expect(content.children[0].className).toContain('sb-void-halo');
        // Only the name's lettering is artwork now (no aurora image to decode).
        expect(overlay.querySelectorAll('img')).toHaveLength(1);
    });

    it('moves the progress line forward only, by milestone, and fills it as the cover lifts', async () => {
        expect(setCinematicLoadingProgress('presented')).toBeNull(); // no cover, nothing to move
        showCinematicLoadingOverlay('SERENITY');
        const overlay = document.getElementById('cinematic-loading-overlay');
        const content = overlay.querySelector('[data-cinematic-role="content"]');
        expect(content.children.at(-1).textContent).toBe('Watch · Breathe · Try effects');
        expect(overlay.dataset.progress).toBe(MODE_LOADING_STEPS.shown.toFixed(3));
        expect(setCinematicLoadingProgress('activated')).toBe(MODE_LOADING_STEPS.activated);
        expect(setCinematicLoadingProgress('presented')).toBe(MODE_LOADING_STEPS.activated);
        expect(setCinematicLoadingProgress('no-such-step')).toBe(MODE_LOADING_STEPS.activated);
        expect(setCinematicLoadingProgress(0.9)).toBe(0.9);
        expect(overlay.dataset.progress).toBe('0.900');
        const dismissed = dismissCinematicLoadingOverlay({ minVisibleMs: 0, fadeOutMs: 20 });
        expect(overlay.dataset.progress).toBe('1.000');
        await vi.advanceTimersByTimeAsync(100);
        await dismissed;
    });

    it('fills the progress line when the cover turns into the countdown', async () => {
        showCinematicLoadingOverlay('LOCAL VERSUS · FREE-FOR-ALL');
        setCinematicLoadingProgress('settled');
        const countdown = transitionCinematicLoadingOverlayToCountdown({
            startCount: 1, countIntervalMs: 10, goHoldMs: 10, overlayFadeMs: 10,
        });
        expect(document.getElementById('cinematic-loading-overlay').dataset.progress).toBe('1.000');
        animationFrames.flush();
        await vi.advanceTimersByTimeAsync(200);
        await countdown;
    });

    it.each([-3600000, 0, 3600000])('dismisses the cover on schedule after a %i ms wall jump', async (jump) => {
        showCinematicLoadingOverlay('INFINITY');
        vi.advanceTimersByTime(200);
        vi.setSystemTime(Date.now() + jump);
        const done = vi.fn();
        const closed = dismissCinematicLoadingOverlay({ minVisibleMs: 800, fadeOutMs: 100 }).then(done);
        await vi.advanceTimersByTimeAsync(759); // 600 ms remaining, 100 ms fade and 60 ms grace
        expect(done).not.toHaveBeenCalled();
        await vi.advanceTimersByTimeAsync(1);
        expect(done).toHaveBeenCalledOnce();
        await closed;
        expect(document.getElementById('cinematic-loading-overlay')).toBeNull();
    });

    it.each([-3600000, 0, 3600000])('holds Versus and Odyssey covers through a %i ms wall jump', async (jump) => {
        const cover = showCinematicLoadingOverlay('ODYSSEY');
        vi.advanceTimersByTime(200);
        vi.setSystemTime(Date.now() + jump);
        const local = Object.assign(Object.create(LocalMultiplayerMode.prototype), {
            matchStartLoadingOverlay: cover,
        });
        const odyssey = Object.assign(Object.create(OdysseyMode.prototype), {
            _overlayShownAt: cover.shownAt,
            _initializeOdysseyBoard: vi.fn().mockResolvedValue(true),
            _perfMark: vi.fn(),
            _perfMeasure: vi.fn(),
            _dismissCinematicLoadingOverlay: vi.fn(),
            closeOdysseyNavigator: vi.fn(),
            _restoreBoardOverlayAfterLaunchAttempt: vi.fn(),
            _unlockOdysseyBoardAfterLaunchAttempt: vi.fn(),
            setOdysseyNavigatorButtonVisible: vi.fn(),
            _stopPhaserBoardScene: vi.fn(),
            _scheduleDeferredWarpPreinit: vi.fn(),
        });
        const localReady = vi.fn();
        const mapReady = vi.fn();
        const wait = local._waitForMatchStartLoadingOverlayMinVisible(800).then(localReady);
        const map = odyssey._showBoardView({ minOverlayDisplayMs: 800 }).then(mapReady);
        await vi.advanceTimersByTimeAsync(599);
        expect(localReady).not.toHaveBeenCalled();
        expect(mapReady).not.toHaveBeenCalled();
        await vi.advanceTimersByTimeAsync(1);
        expect(localReady).toHaveBeenCalledOnce();
        expect(mapReady).toHaveBeenCalledWith(true);
        await Promise.all([wait, map]);
    });

    it('lets a mode adopt the cover main put up for it, without restarting it', () => {
        const first = showCinematicLoadingOverlay('ODYSSEY');
        const cover = document.getElementById('cinematic-loading-overlay');
        setCinematicLoadingProgress('presented');
        vi.advanceTimersByTime(300);
        const release = Object.assign(vi.fn(), { uncover: vi.fn() });
        const themeManager = { beginLoadingSurface: vi.fn(() => release) };
        const adopted = showCinematicLoadingOverlay('ODYSSEY', { themeManager });
        expect(document.getElementById('cinematic-loading-overlay')).toBe(cover);
        expect(adopted.shownAt).toBe(first.shownAt);
        expect(cover.dataset.progress).toBe(MODE_LOADING_STEPS.presented.toFixed(3));
        expect(themeManager.beginLoadingSurface).toHaveBeenCalledWith('cinematic-loading');
        // Another mode's cover replaces it, and lets its loading surface go.
        showCinematicLoadingOverlay('INFINITY');
        expect(document.getElementById('cinematic-loading-overlay')).not.toBe(cover);
        expect(release).toHaveBeenCalledOnce();
    });

    it('does not make a mode that adopted a painted cover wait its frames again (perf audit 2026-10-28)', async () => {
        showCinematicLoadingOverlay('ODYSSEY');
        const first = waitForCinematicLoadingOverlayPresented();
        await vi.advanceTimersByTimeAsync(0);
        animationFrames.flush();
        await vi.advanceTimersByTimeAsync(1);
        await first;
        // Odyssey adopts the cover main painted and waits on it: no frames owed this time.
        showCinematicLoadingOverlay('ODYSSEY');
        const ready = vi.fn();
        const again = waitForCinematicLoadingOverlayPresented().then(ready);
        await vi.advanceTimersByTimeAsync(0);
        expect(ready).toHaveBeenCalledOnce();
        await again;
        // A fresh cover is owed its frames.
        showCinematicLoadingOverlay('INFINITY');
        const freshReady = vi.fn();
        waitForCinematicLoadingOverlayPresented().then(freshReady);
        await vi.advanceTimersByTimeAsync(0);
        expect(freshReady).not.toHaveBeenCalled();
    });

    it('lets what it fades off take input from the start of the fade, when asked', async () => {
        showCinematicLoadingOverlay('ODYSSEY');
        const cover = document.getElementById('cinematic-loading-overlay');
        const dismissed = dismissCinematicLoadingOverlay({ minVisibleMs: 0, fadeOutMs: 100, releaseInput: true });
        expect(cover.style.pointerEvents).toBe('none');
        await vi.advanceTimersByTimeAsync(200);
        await dismissed;
        showCinematicLoadingOverlay('SINGLE PLAYER');
        const other = document.getElementById('cinematic-loading-overlay');
        const kept = dismissCinematicLoadingOverlay({ minVisibleMs: 0, fadeOutMs: 100 });
        expect(other.style.pointerEvents).not.toBe('none'); // other modes keep the cover's input
        await vi.advanceTimersByTimeAsync(200);
        await kept;
    });

    it('never adopts a cover that is already on its way out', async () => {
        showCinematicLoadingOverlay('SINGLE PLAYER');
        const leaving = document.getElementById('cinematic-loading-overlay');
        const dismissed = dismissCinematicLoadingOverlay({ minVisibleMs: 100, fadeOutMs: 20 });
        showCinematicLoadingOverlay('SINGLE PLAYER');
        const fresh = document.getElementById('cinematic-loading-overlay');
        expect(fresh).not.toBe(leaving);
        await vi.advanceTimersByTimeAsync(200);
        await dismissed;
        expect(document.getElementById('cinematic-loading-overlay')).toBe(fresh);
    });

    it('orders the entry milestones as entry reaches them', () => {
        const order = ['shown', 'presented', 'prepared', 'activated', 'started', 'themeReady',
            'contentLoaded', 'settled', 'done'];
        expect(Object.keys(MODE_LOADING_STEPS)).toEqual(order);
        for (let i = 1; i < order.length; i++) {
            expect(MODE_LOADING_STEPS[order[i]]).toBeGreaterThan(MODE_LOADING_STEPS[order[i - 1]]);
        }
        expect(MODE_LOADING_STEPS.done).toBe(1);
    });

    it.each([
        ['SINGLE PLAYER', 'single-player', 'SINGLE PLAYER'],
        ['ONLINE VERSUS', 'online-versus', 'ONLINE VERSUS'],
        ['LOCAL VERSUS · FREE-FOR-ALL', 'local-versus', 'LOCAL VERSUS'],
        ['INFINITY', 'infinity', 'INFINITY'],
        ['ODYSSEY', 'odyssey', 'ODYSSEY'],
        ['SERENITY', 'serenity', 'SERENITY'],
        ['STILLFALL', 'stillfall', 'STILLFALL'],
    ])('uses the mode name as the hero wordmark for %s', (title, asset, label) => {
        showCinematicLoadingOverlay(title);
        const heading = document.querySelector('[data-cinematic-role="title"]');
        expect(heading.children[0].src).toBe(`./assets/branding/modes/${asset}.svg`);
        expect(heading.children[0].alt).toBe(label);
    });

    it('does not hang when a backgrounded page stops presenting frames', async () => {
        showCinematicLoadingOverlay('ODYSSEY');
        const presented = waitForCinematicLoadingOverlayPresented();
        await vi.advanceTimersByTimeAsync(250);
        await expect(presented).resolves.toBeUndefined();
    });

    it('does not remove a newer cover when an older dismissal finishes', async () => {
        showCinematicLoadingOverlay('INFINITY');
        const dismiss = dismissCinematicLoadingOverlay({ minVisibleMs: 100, fadeOutMs: 20 });
        showCinematicLoadingOverlay('MULTIPLAYER');
        const replacement = document.getElementById('cinematic-loading-overlay');
        await vi.advanceTimersByTimeAsync(200);
        await dismiss;
        expect(document.getElementById('cinematic-loading-overlay')).toBe(replacement);
    });

    it('stops countdown callbacks when another loading screen replaces it', async () => {
        const onGo = vi.fn();
        const countdown = transitionCinematicLoadingOverlayToCountdown({
            startCount: 3, countIntervalMs: 100, onGo,
        });
        animationFrames.flush();
        showCinematicLoadingOverlay('SINGLE PLAYER');
        await vi.advanceTimersByTimeAsync(400);
        await countdown;
        expect(onGo).not.toHaveBeenCalled();
        expect(document.getElementById('cinematic-loading-overlay').ariaLabel).toBe('Loading SINGLE PLAYER');
    });

    it('draws the count as a meter of cells and keeps the layer visible while active', async () => {
        const onCount = vi.fn();
        const onFirstCountVisible = vi.fn();

        const transitionPromise = transitionCinematicLoadingOverlayToCountdown({
            startCount: 5,
            countIntervalMs: 100,
            goHoldMs: 30,
            overlayFadeMs: 20,
            onCount,
            onFirstCountVisible,
        });

        animationFrames.flush();

        const {
            overlay,
            backdrop,
            layer,
            text,
        } = getCountdownNodes();

        expect(overlay).toBeTruthy();
        expect(layer).toBeTruthy();
        expect(text).toBeTruthy();
        // The old tile of light behind the numeral is gone: the cells carry the light.
        expect(overlay.querySelector('[data-cinematic-role="countdown-plate"]')).toBeNull();
        expect(layer.style.opacity).toBe('1');
        // Five numbers and GO; the first locks in, the rest to come. Screen readers hear the count.
        expect(readMeter(text)).toMatchObject({ spoken: '5', hidden: 'true', cells: '5:current ·:next ·:next ·:next ·:next ·:next' });
        // Keystone countdown: lavender for the high counts (docs/MENU_UI_OVERHAUL_2026-10.md).
        expect(readMeter(text).current.style['--cd-rgb']).toBe('184, 164, 255');
        expect(text.style.backdropFilter ?? '').not.toContain('blur');
        expect(backdrop.style.opacity).toBe('0.84');
        expect(onFirstCountVisible).toHaveBeenCalledOnce();
        expect(onCount).toHaveBeenCalledWith(5);

        vi.advanceTimersByTime(100);

        expect(readMeter(text)).toMatchObject({ spoken: '4', cells: '·:past 4:current ·:next ·:next ·:next ·:next' });
        expect(layer.style.opacity).toBe('1');
        expect(overlay.isConnected).toBe(true);

        await vi.advanceTimersByTimeAsync(520);
        await transitionPromise;
    });

    it('applies per-count colors and transitions to GO before removing the overlay', async () => {
        const onGo = vi.fn();

        const transitionPromise = transitionCinematicLoadingOverlayToCountdown({
            startCount: 3,
            countIntervalMs: 100,
            goHoldMs: 40,
            overlayFadeMs: 20,
            onGo,
        });

        animationFrames.flush();

        const { text, layer } = getCountdownNodes();
        const hue = () => readMeter(text).current.style['--cd-rgb'];
        // The spectrum walks down the count and lands on coral for GO; three numbers and GO.
        expect(readMeter(text)).toMatchObject({ spoken: '3', cells: '3:current ·:next ·:next ·:next' });
        expect(hue()).toBe('184, 164, 255');

        vi.advanceTimersByTime(100);
        expect(readMeter(text)).toMatchObject({ spoken: '2', cells: '·:past 2:current ·:next ·:next' });
        expect(hue()).toBe('158, 232, 237');

        vi.advanceTimersByTime(100);
        expect(readMeter(text)).toMatchObject({ spoken: '1', cells: '·:past ·:past 1:current ·:next' });
        expect(hue()).toBe('197, 241, 207');

        vi.advanceTimersByTime(100);
        expect(readMeter(text)).toMatchObject({ spoken: 'GO', cells: '·:past ·:past ·:past GO:current' });
        expect(hue()).toBe('255, 172, 136');
        expect(layer.dataset.count).toBe('go');
        expect(onGo).toHaveBeenCalledOnce();

        await vi.advanceTimersByTimeAsync(120);
        await transitionPromise;

        expect(document.getElementById('cinematic-loading-overlay')).toBeNull();
    });
});
