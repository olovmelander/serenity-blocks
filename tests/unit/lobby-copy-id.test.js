import {
    afterEach, beforeEach, describe, expect, it, vi,
} from 'vitest';
import { LobbyWaitingRoom } from '../../src/ui/lobby-waiting-room.js';

describe('sharing the current lobby ID', () => {
    const id = '105167760748100670';
    let room;
    let copy;
    let button;
    let hint;
    let write;

    beforeEach(() => {
        vi.useFakeTimers();
        write = vi.fn(async () => {});
        vi.stubGlobal('navigator', { clipboard: { writeText: write } });
        const nodes = new Map();
        const classes = () => Object.assign(new Set(), { remove(key) { this.delete(key); } });
        const querySelector = (selector) => {
            if (!nodes.has(selector)) {
                nodes.set(selector, {
                    classList: classes(),
                    addEventListener(type, handler) { this[type] = handler; },
                    setAttribute(name, value) { this[name] = value; },
                });
            }
            return nodes.get(selector);
        };
        room = Object.assign(Object.create(LobbyWaitingRoom.prototype), {
            container: { querySelector, classList: classes() },
            gameState: { players: new Map(), matchConfig: {}, lobbyId: id },
            isVisible: true,
        });
        room.setupEventListeners();
        room.setLobbyType('public');
        room.updateMatchInfo();
        hint = room.$('lobby-id-hint');
        button = room.$('copy-lobby-id');
        copy = () => button.click({ stopPropagation() {} });
    });

    afterEach(() => {
        vi.useRealTimers();
        vi.unstubAllGlobals();
    });

    it.each(['missing', 'denied', 'exception'])('offers manual copying if access is %s', async (reason) => {
        if (reason === 'missing') navigator.clipboard = undefined;
        if (reason === 'denied') write.mockRejectedValueOnce(new Error('denied'));
        if (reason === 'exception') write.mockImplementationOnce(() => { throw Error('disabled'); });
        await copy();
        expect(hint.textContent).toMatch(/Select the ID/);
        expect(button.classList.has('copied')).toBe(false);
        expect(vi.getTimerCount()).toBe(0);
    });

    it('confirms the exact ID until the latest successful feedback expires', async () => {
        await copy();
        expect(write).toHaveBeenCalledWith(id);
        expect(button['aria-label']).toBe('Lobby ID copied');
        vi.advanceTimersByTime(1000);
        await copy();
        vi.advanceTimersByTime(500);
        expect(button.classList.has('copied')).toBe(true);
        vi.advanceTimersByTime(900);
        expect(button.classList.has('copied')).toBe(false);
        expect(button['aria-label']).toBe('Copy lobby ID');
        expect(vi.getTimerCount()).toBe(0);
    });

    it('ignores a late result across hide and reopen, and clears a pending success timer', async () => {
        const pending = Promise.withResolvers();
        write.mockReturnValueOnce(pending.promise);
        const first = copy();
        room.hide();
        room.isVisible = true;
        pending.resolve();
        await first;
        expect(button.classList.has('copied')).toBe(false);
        await copy();
        expect(button.classList.has('copied')).toBe(true);
        room.hide();
        expect(vi.getTimerCount()).toBe(0);
        expect(button.classList.has('copied')).toBe(false);
    });

    it('keeps only the latest result for the currently displayed lobby', async () => {
        const pending = Promise.withResolvers();
        write.mockReturnValueOnce(pending.promise);
        const first = copy();
        await copy();
        pending.reject(new Error('late denial'));
        await first;
        expect(hint.textContent).toBe('Lobby ID copied.');
        room.gameState.lobbyId = 'new';
        room.updateMatchInfo();
        expect(button.classList.has('copied')).toBe(false);
        expect(vi.getTimerCount()).toBe(0);
    });

    it('never sends a hidden ID or the last ID while connecting', async () => {
        room.setLobbyType('private');
        await copy();
        room.setLobbyType('friends');
        room.gameState.lobbyId = null;
        room.updateMatchInfo();
        expect(room.$('lobby-id-display').textContent).toBe('Connecting…');
        expect(button.disabled).toBe(true);
        await copy();
        expect(write).not.toHaveBeenCalled();
    });
});
