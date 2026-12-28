import { afterEach, describe, expect, it, vi } from 'vitest';
import { DemoBrowser } from '../../src/ui/demo-browser.js';

vi.mock('../../src/ui/intro-animation.js', () => ({ introAnimation: { dismiss: vi.fn() } }));

function fixture() {
    let resolveDelete;
    const deletion = new Promise((resolve) => { resolveDelete = resolve; });
    const deleteButton = {};
    const nextButton = { focus: vi.fn() };
    const classes = new Set(['visible']);
    vi.stubGlobal('document', { activeElement: deleteButton });
    const browser = Object.assign(Object.create(DemoBrowser.prototype), {
        refreshGeneration: 0,
        modal: {
            contains: (element) => element === deleteButton,
            classList: {
                contains: (value) => classes.has(value),
                remove: (value) => classes.delete(value),
                add: (value) => classes.add(value),
            },
        },
        listContainer: { querySelector: () => nextButton },
        demoManager: { deleteDemo: vi.fn(() => deletion) },
        refreshList: vi.fn(async () => {}),
        setStatus: vi.fn(),
    });
    return { browser, nextButton, resolveDelete };
}

afterEach(() => vi.unstubAllGlobals());

describe('replay selection ownership', () => {
    function playback() {
        const { browser } = fixture();
        const loads = new Map();
        browser.demoManager.loadDemo = (id) => new Promise((resolve) => {
            loads.set(id, () => resolve({ id }));
        });
        const manager = {
            activateMode: vi.fn().mockResolvedValue(),
            isModeActive: vi.fn(() => true),
            startCurrentMode: vi.fn().mockResolvedValue(),
        };
        browser.gameModeManager = manager;
        return { browser, manager, finish: (id) => loads.get(id)() };
    }

    it('does not open a replay that loads after the player closes the sheet', async () => {
        const { browser, manager, finish } = playback();
        const playing = browser.playDemo(3);
        browser.hide();
        finish(3);
        await playing;
        expect(manager.activateMode).not.toHaveBeenCalled();
        expect(manager.startCurrentMode).not.toHaveBeenCalled();
    });

    it('plays only the latest choice when the earlier one loads first', async () => {
        const { browser, manager, finish } = playback();
        const old = browser.playDemo(3);
        const next = browser.playDemo(7);
        finish(3);
        await old;
        expect(browser.isOpen()).toBe(true);
        finish(7);
        await next;
        expect(manager.activateMode).toHaveBeenCalledExactlyOnceWith('single');
        expect(manager.startCurrentMode).toHaveBeenCalledExactlyOnceWith({ demo: { id: 7 } });
    });

    it('does not start a replacement game when replay activation was interrupted', async () => {
        const { browser, manager, finish } = playback();
        manager.isModeActive.mockReturnValue(false);
        const playing = browser.playDemo(3);
        finish(3);
        await playing;
        expect(manager.activateMode).toHaveBeenCalledWith('single');
        expect(manager.startCurrentMode).not.toHaveBeenCalled();
    });
});

describe('replay deletion focus ownership', () => {
    it('never refreshes or focuses a reopened list on behalf of an old deletion', async () => {
        const { browser, nextButton, resolveDelete } = fixture();
        const deleting = browser.deleteDemo(7);
        browser.hide();
        browser.show();
        resolveDelete();
        await deleting;
        expect(browser.refreshList).toHaveBeenCalledOnce();
        expect(nextButton.focus).not.toHaveBeenCalled();
        expect(browser.setStatus).not.toHaveBeenCalledWith('Replay deleted.', 'success');
    });

    it('announces only the current opening when the older list finishes late', async () => {
        const { browser } = fixture();
        browser.announce = vi.fn();
        const slow = Promise.withResolvers();
        browser.refreshList.mockReturnValueOnce(slow.promise);
        browser.hide();
        browser.show();
        browser.hide();
        browser.show();
        slow.resolve();
        await slow.promise;
        expect(browser.announce.mock.calls.filter(([name]) => name === 'modalShown')).toHaveLength(1);
    });

    it('does not focus a hidden replay sheet when deletion finishes after close', async () => {
        const { browser, nextButton, resolveDelete } = fixture();
        const deleting = browser.deleteDemo(7);
        browser.hide();
        const menuButton = {};
        document.activeElement = menuButton;
        resolveDelete();
        await deleting;
        expect(browser.demoManager.deleteDemo).toHaveBeenCalledWith(7);
        expect(nextButton.focus).not.toHaveBeenCalled();
        expect(document.activeElement).toBe(menuButton);
    });

    it('restores focus to the next replay when the sheet stays open', async () => {
        const { browser, nextButton, resolveDelete } = fixture();
        const deleting = browser.deleteDemo(7);
        resolveDelete();
        await deleting;
        expect(nextButton.focus).toHaveBeenCalledWith({ preventScroll: true });
    });
});

it('releases the file picker, status timer and list on shutdown', async () => {
    vi.useFakeTimers();
    try {
        const picker = Object.assign(new EventTarget(), { click: vi.fn() });
        const button = new EventTarget();
        const nodes = {
            'import-demo-input': picker,
            'import-demo-btn': button,
            'demo-browser-status': { dataset: {} },
            'demo-list': { innerHTML: 'old replay' },
        };
        vi.stubGlobal('document', { getElementById: (id) => nodes[id] });
        const demoManager = { importFromJSON: vi.fn(), saveDemo: vi.fn() };
        const browser = new DemoBrowser(demoManager, {});
        browser.setStatus('Replay imported.');
        expect(vi.getTimerCount()).toBe(1);
        const read = Promise.withResolvers();
        const target = { files: [{ text: () => read.promise }], value: 'old.json' };
        const pending = browser.handleFileImport({ target });
        target.value = 'new.json';
        browser.destroy();
        browser.destroy();
        read.resolve('{}');
        await pending;
        expect(demoManager.importFromJSON).not.toHaveBeenCalled();
        expect(demoManager.saveDemo).not.toHaveBeenCalled();
        expect(target.value).toBe('new.json');
        button.dispatchEvent(new Event('click'));
        expect(picker.click).not.toHaveBeenCalled();
        expect(vi.getTimerCount()).toBe(0);
        expect(nodes['demo-list'].innerHTML).toBe('');
    } finally {
        vi.useRealTimers();
    }
});
