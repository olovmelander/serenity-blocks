import { afterEach, expect, it, vi } from 'vitest';
import { ModalManager, setupModalUI } from '../../src/ui/modals.js';

afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
});

function fixture() {
    const track = new EventTarget();
    const scores = new EventTarget();
    const scroll = Object.assign(new EventTarget(), { dataset: {} });
    const classes = new Set(['visible']);
    const settings = {
        dataset: {},
        querySelector: (key) => (key === '.settings-scroll-container' ? scroll : null),
        classList: {
            contains: (name) => classes.has(name),
            toggle: (name, value) => (value ? classes.add(name) : classes.delete(name)),
        },
    };
    const nodes = { 'next-track-btn': track, 'highscores-icon-btn': scores };
    vi.stubGlobal('document', Object.assign(new EventTarget(), {
        body: { classList: settings.classList },
        getElementById: (id) => nodes[id],
    }));
    vi.stubGlobal('window', new EventTarget());
    const manager = Object.assign(Object.create(ModalManager.prototype), {
        modals: { settings }, menuCoverage: { destroy: vi.fn() },
    });
    const callbacks = { onNextTrack: vi.fn(), onHighScoresOpen: vi.fn() };
    setupModalUI(manager, callbacks);
    return { manager, callbacks, track, scores, scroll, classes };
}

it('runs only the current menu callbacks after setup repeats or the owner closes', () => {
    const { manager, callbacks, track, scores } = fixture();
    const current = { onNextTrack: vi.fn(), onHighScoresOpen: vi.fn() };
    setupModalUI(manager, current);
    track.dispatchEvent(new Event('click'));
    scores.dispatchEvent(new Event('click'));
    manager.destroy();
    track.dispatchEvent(new Event('click'));
    scores.dispatchEvent(new Event('click'));
    expect(callbacks.onNextTrack).not.toHaveBeenCalled();
    expect(callbacks.onHighScoresOpen).not.toHaveBeenCalled();
    expect(current.onNextTrack).toHaveBeenCalledOnce();
    expect(current.onHighScoresOpen).toHaveBeenCalledOnce();
});

it('cancels the settings scroll work, including a queued animation frame', () => {
    vi.useFakeTimers();
    vi.stubGlobal('requestAnimationFrame', (cb) => setTimeout(cb, 16));
    vi.stubGlobal('cancelAnimationFrame', clearTimeout);
    const { manager, scroll, classes } = fixture();
    scroll.dispatchEvent(new Event('scroll'));
    vi.advanceTimersByTime(17);
    expect(classes.has('settings-scroll-active')).toBe(true);
    scroll.dispatchEvent(new Event('scroll'));
    manager.destroy();
    scroll.dispatchEvent(new Event('scroll'));
    expect(classes.has('settings-scroll-active')).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
    expect(scroll.dataset.scrollPerfSetup).toBeUndefined();
});
