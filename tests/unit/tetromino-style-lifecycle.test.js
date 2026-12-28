import { afterEach, expect, it, vi } from 'vitest';
import { eventBus, EVENTS } from '../../src/events/event-bus.js';
import { TetrominoStyleManager } from '../../src/rendering/tetromino-style-manager.js';
import { disposeNextQueues, updateNextQueue } from '../../src/ui/next-queue-ui.js';
import { OpponentWatchManager } from '../../src/ui/opponent-watch-manager.js';

afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
});

function install() {
    const root = new EventTarget();
    const palette = vi.fn(() => ({ colors: { I: '#112233' } }));
    root.themeManager = { activeTheme: { getTetrominoConfig: palette } };
    root.settingsManager = { get: () => ({}) };
    vi.stubGlobal('window', root);
    return { root, palette };
}

it('rolls back a partial settings subscription before retrying', () => {
    const { root, palette } = install();
    const manager = new TetrominoStyleManager(root.themeManager, root.settingsManager);
    const baseline = eventBus.listenerCount(EVENTS.THEME_CHANGED);
    vi.spyOn(root, 'addEventListener').mockImplementationOnce(() => { throw new Error('window retired'); });
    try {
        expect(() => manager.init()).toThrow('window retired');
        expect(eventBus.listenerCount(EVENTS.THEME_CHANGED)).toBe(baseline);
        manager.init();
        manager.init();
        palette.mockClear();
        eventBus.emit(EVENTS.THEME_CHANGED);
        expect(palette).toHaveBeenCalledOnce();
    } finally {
        manager.destroy();
    }
    expect(eventBus.listenerCount(EVENTS.THEME_CHANGED)).toBe(baseline);
});

it('removes settings listeners from the window that received them', () => {
    const { root, palette } = install();
    const manager = new TetrominoStyleManager(root.themeManager, root.settingsManager);
    manager.init();
    vi.stubGlobal('window', new EventTarget());
    manager.destroy();
    palette.mockClear();
    root.dispatchEvent(new CustomEvent('settingsChanged', { detail: { reducedMotion: true } }));
    expect(palette).not.toHaveBeenCalled();
});

function element() {
    return Object.assign(new EventTarget(), {
        classList: { add() {}, remove() {}, toggle() {} },
        appendChild(el) { el.parentNode = this; },
        getContext: () => null,
    });
}

it.each(['queue', 'opponents'])('refreshes the %s palette once per world or settings change', (owner) => {
    const { root, palette } = install();
    const panel = element();
    vi.stubGlobal('document', { createElement: element, createDocumentFragment: element, getElementById: () => panel });
    vi.spyOn(OpponentWatchManager.prototype, 'startAnimationLoop').mockImplementation(() => {});
    vi.spyOn(OpponentWatchManager.prototype, 'setupEventListeners').mockImplementation(() => {});
    const baseline = eventBus.listenerCount(EVENTS.THEME_CHANGED);
    const watch = owner === 'opponents' ? new OpponentWatchManager(null) : null;
    try {
        if (watch) expect(watch._getStyleConfig('I').color).toBe('#112233');
        else updateNextQueue(['I']);
        expect(palette).toHaveBeenCalledOnce();
        palette.mockClear().mockReturnValue({ colors: { I: '#332211' } });
        eventBus.emit(EVENTS.THEME_CHANGED);
        expect(palette).toHaveBeenCalledOnce();
        if (watch) expect(watch._getStyleConfig('I').color).toBe('#332211');
        root.dispatchEvent(new CustomEvent('settingsChanged', { detail: { themeBasedTetrominos: true } }));
        expect(palette).toHaveBeenCalledTimes(2);
    } finally {
        if (watch) watch.destroy();
        else disposeNextQueues();
    }
    expect(eventBus.listenerCount(EVENTS.THEME_CHANGED)).toBe(baseline);
});
