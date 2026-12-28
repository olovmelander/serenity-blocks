import {
    afterEach, beforeEach, describe, expect, it, vi,
} from 'vitest';
import { closeLayer, openLayer } from '../../src/ui/components/mp-sheet.js';
import { LobbyWaitingRoom } from '../../src/ui/lobby-waiting-room.js';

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
    });

    afterEach(() => {
        room.hide();
        closeLayer(dialog);
        vi.useRealTimers();
        vi.unstubAllGlobals();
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
