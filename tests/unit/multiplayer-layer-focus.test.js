import {
    afterEach, beforeEach, describe, expect, it, vi,
} from 'vitest';
import { closeLayer, openLayer } from '../../src/ui/components/mp-sheet.js';
import { LobbyWaitingRoom } from '../../src/ui/lobby-waiting-room.js';
import { MatchResultsModal } from '../../src/ui/match-results-modal.js';

function layer() {
    const root = {
        isConnected: true,
        classList: { contains: () => false, add: vi.fn(), remove: vi.fn() },
        contains: (element) => element?.parentElement === root,
        querySelectorAll: () => [root.leave],
        querySelector: (id) => (id === '#ready-btn' ? root.ready : null),
    };
    for (const name of ['leave', 'ready', 'chat']) {
        root[name] = {
            parentElement: root,
            checkVisibility: () => true,
            focus() { document.activeElement = this; },
        };
    }
    return root;
}

describe('multiplayer keyboard focus across rapid screen changes', () => {
    let panel;
    let room;
    let dialog;
    let paint;
    let results;

    beforeEach(() => {
        vi.useFakeTimers();
        const frames = [];
        paint = () => frames.splice(0).forEach((fn) => fn());
        vi.stubGlobal('requestAnimationFrame', (fn) => frames.push(fn));
        vi.stubGlobal('window', new EventTarget());
        vi.stubGlobal('document', { body: {}, activeElement: null });
        panel = layer();
        dialog = layer();
        room = Object.assign(Object.create(LobbyWaitingRoom.prototype), {
            container: panel, gameState: {}, updateUI: vi.fn(), renderChat: vi.fn(),
        });
        const table = layer();
        table.remove = () => { table.isConnected = false; };
        results = Object.assign(Object.create(MatchResultsModal.prototype), {
            container: table,
            playAgainBtn: table.ready,
            returnLobbyBtn: table.leave,
            updateContent: vi.fn(),
            updateHostState: vi.fn(),
            renderChat: vi.fn(),
        });
    });

    afterEach(() => {
        room.hide();
        results.destroy();
        closeLayer(dialog);
        vi.useRealTimers();
        vi.unstubAllGlobals();
    });

    it('can destroy results before their first paint', async () => {
        results.show({}, { isHost: true });
        results.destroy();
        await Promise.resolve();
        expect(paint).not.toThrow();
        expect(results.isVisible).toBe(false);
    });

    it('focuses the current host action and clears the previous hide timer on reopen', async () => {
        results.show({}, { isHost: false });
        results.hide();
        results.show({}, { isHost: true });
        await Promise.resolve();
        paint();
        expect(document.activeElement).toBe(results.playAgainBtn);
        expect(vi.getTimerCount()).toBe(0);
        results.hide();
        results.destroy();
        expect(vi.getTimerCount()).toBe(0);
    });

    it('keeps focus in a dialog opened over results before their first paint', async () => {
        results.show({}, { isHost: true });
        openLayer(dialog, vi.fn());
        dialog.chat.focus();
        await Promise.resolve();
        paint();
        expect(document.activeElement).toBe(dialog.chat);
    });

    it('reopens at the first row and reveals the new host action after changing roles', async () => {
        results.show({}, { isHost: false });
        await Promise.resolve();
        paint();
        expect(document.activeElement).toBe(results.returnLobbyBtn);
        results.hide();
        const stats = { scrollTo: vi.fn() };
        results.container.scrollTo = vi.fn();
        results.container.querySelector = (selector) => (selector === '.match-results-stats' ? stats : null);
        results.playAgainBtn.scrollIntoView = vi.fn();
        results.show({}, { isHost: true });
        await Promise.resolve();
        paint();
        expect(stats.scrollTo).toHaveBeenCalledWith(0, 0);
        expect(results.container.scrollTo).toHaveBeenCalledWith(0, 0);
        expect(document.activeElement).toBe(results.playAgainBtn);
        expect(results.playAgainBtn.scrollIntoView).toHaveBeenCalledOnce();
    });

    it('does not redirect a reopened chat field to Leave on the next frame', async () => {
        room.show();
        room.hide();
        room.show();
        panel.chat.focus();
        await Promise.resolve();
        paint();
        vi.advanceTimersByTime(60);
        expect(document.activeElement).toBe(panel.chat);
    });

    it('selects Ready when the previous surface and the room change in the same frame', async () => {
        openLayer(dialog, vi.fn());
        closeLayer(dialog);
        room.show();
        await Promise.resolve();
        paint();
        vi.advanceTimersByTime(60);
        expect(document.activeElement).toBe(panel.ready);
    });

    it('keeps focus on a new dialog while the initial room refresh runs underneath it', async () => {
        room.show();
        openLayer(dialog, vi.fn());
        dialog.chat.focus();
        await Promise.resolve();
        paint();
        vi.advanceTimersByTime(60);
        expect(document.activeElement).toBe(dialog.chat);
    });
});
