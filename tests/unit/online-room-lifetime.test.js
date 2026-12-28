import {
    afterEach, beforeEach, describe, expect, it, vi,
} from 'vitest';
import { OnlineMultiplayerMode } from '../../src/core/game-modes/OnlineMultiplayerMode.js';
import { eventBus } from '../../src/events/event-bus.js';
import { emitMultiplayerEvent, MULTIPLAYER_EVENTS } from '../../src/events/multiplayer-events.js';
import { LobbyWaitingRoom } from '../../src/ui/lobby-waiting-room.js';
import { MatchResultsModal } from '../../src/ui/match-results-modal.js';
import { confirmSheet } from '../../src/ui/components/mp-sheet.js';

vi.mock('phaser', () => ({ default: {} }));
vi.mock('../../src/rendering/phaser/board-juice.js', () => ({ BoardJuice: class BoardJuice {} }));
vi.mock('../../src/ui/components/mp-sheet.js', async (original) => ({
    ...await original(), confirmSheet: vi.fn(),
}));

describe('online room lifetime', () => {
    let mode;
    const chat = MULTIPLAYER_EVENTS.CHAT_MESSAGE;

    beforeEach(() => {
        vi.useFakeTimers();
        vi.spyOn(console, 'log').mockImplementation(() => {});
        vi.stubGlobal('window', new EventTarget());
        vi.spyOn(LobbyWaitingRoom.prototype, 'createUI').mockImplementation(function createUI() {
            const input = { value: '', addEventListener: vi.fn() };
            this.container = {
                querySelector: () => input,
                classList: { add: vi.fn(), remove: vi.fn() },
                remove: vi.fn(),
            };
            this.setupEventListeners();
        });
        mode = new OnlineMultiplayerMode({});
        mode.ffaGameState = { cleanup: vi.fn() };
    });

    afterEach(() => {
        mode.lobbyWaitingRoom?.destroy();
        mode.cleanupHandlers.forEach((cleanup) => cleanup());
        vi.useRealTimers();
        vi.restoreAllMocks();
        vi.unstubAllGlobals();
    });

    it('receives chat exactly once while visible and releases the room on destruction', () => {
        const before = eventBus.listenerCount(chat);
        mode.showWaitingRoom();
        const room = mode.lobbyWaitingRoom;
        const show = vi.spyOn(room, 'addChatMessage').mockImplementation(() => {});
        room.show();
        emitMultiplayerEvent(chat, { message: 'one' });
        room.hide();
        emitMultiplayerEvent(chat, { message: 'two' });
        room.show();
        emitMultiplayerEvent(chat, { message: 'three' });
        room.destroy();
        emitMultiplayerEvent(chat, { message: 'four' });
        expect(eventBus.listenerCount(chat)).toBe(before);
        expect(show.mock.calls.map(([line]) => line.message)).toEqual(['one', 'three']);
    });

    it('keeps the room for a rematch but drops private drafts and roster history on rejoin', () => {
        mode.showWaitingRoom();
        const room = mode.lobbyWaitingRoom;
        const panel = room.container;
        room.$('lobby-chat-input').value = 'private note';
        room.hide();
        mode.showWaitingRoom();
        expect(mode.lobbyWaitingRoom).toBe(room);
        expect(room.$('lobby-chat-input').value).toBe('private note');

        mode.ffaGameState = { cleanup: vi.fn() };
        mode.showWaitingRoom();
        expect(panel.remove).toHaveBeenCalledOnce();
        expect(mode.lobbyWaitingRoom.$('lobby-chat-input').value).toBe('');
        expect(vi.getTimerCount()).toBe(2);
    });

    it('keeps a results draft in one session only', () => {
        const input = { value: '' };
        const panel = {
            querySelector: () => input,
            classList: { add: vi.fn(), remove: vi.fn() },
            remove: vi.fn(),
        };
        vi.spyOn(MatchResultsModal.prototype, 'createUI').mockImplementation(function createUI() {
            this.container = panel;
        });
        const modal = new MatchResultsModal();
        modal.updateContent = vi.fn();
        modal.updateHostState = vi.fn();
        modal.renderChat = vi.fn();
        try {
            const gameState = mode.ffaGameState;
            modal.show({}, { gameState });
            input.value = 'private note';
            modal.hide();
            modal.show({}, { gameState });
            expect(input.value).toBe('private note');
            modal.hide();
            modal.show({}, { gameState: {} });
            expect(input.value).toBe('');
        } finally {
            modal.destroy();
        }
    });

    it('a delayed leave confirmation cannot close a reopened room', async () => {
        const answer = Promise.withResolvers();
        confirmSheet.mockReturnValueOnce(answer.promise);
        mode.showWaitingRoom();
        const room = mode.lobbyWaitingRoom;
        const leave = room.leaveLobby();
        room.hide();
        room.show();
        answer.resolve(true);
        await leave;
        expect(room.isVisible).toBe(true);
        expect(room.gameState.cleanup).not.toHaveBeenCalled();
        expect(confirmSheet.mock.calls.at(-1)[0].signal.aborted).toBe(true);
    });
});
