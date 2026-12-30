import {
    afterEach, beforeEach, describe, expect, it, vi,
} from 'vitest';
import { GameModeManager } from '../../src/core/game-modes/GameModeManager.js';
import { OnlineMultiplayerMode } from '../../src/core/game-modes/OnlineMultiplayerMode.js';
import { SteamNetworking } from '../../src/core/steam/steam-networking.js';
import { eventBus } from '../../src/events/event-bus.js';
import { MULTIPLAYER_EVENTS } from '../../src/events/multiplayer-events.js';
import { getTopLayerElement } from '../../src/ui/components/mp-sheet.js';
import { LobbyBrowser } from '../../src/ui/lobby-browser.js';
import { MatchConfigModal } from '../../src/ui/match-config-modal.js';
import { MatchResultsModal } from '../../src/ui/match-results-modal.js';

vi.mock('phaser', () => ({ default: {} }));
vi.mock('../../src/rendering/phaser/board-juice.js', () => ({ BoardJuice: vi.fn() }));
vi.mock('../../src/ui/online-play-notice.js', async (original) => ({
    ...await original(), ensureOnlinePlayNotice: async () => true,
}));

describe('online lobby lifetime', () => {
    let mode;
    let manager;
    let mounted;
    let prepareForThemes;
    let drain;

    beforeEach(() => {
        vi.useFakeTimers();
        vi.spyOn(console, 'log').mockImplementation(() => {});
        vi.stubGlobal('document', { getElementById: () => null, querySelector: () => null });
        vi.stubGlobal('window', new EventTarget());

        // Keep real show, close, focus ownership and timers. Skip only the markup.
        mounted = new Set();
        function createUI() {
            const classes = new Set(['hidden']);
            this.container = {
                isConnected: true,
                classList: {
                    add: (name) => classes.add(name),
                    remove: (name) => classes.delete(name),
                    contains: (name) => classes.has(name),
                },
                querySelector: () => ({ hidden: true, setAttribute() {}, removeAttribute() {} }),
                remove() { this.isConnected = false; mounted.delete(this); },
            };
            mounted.add(this.container);
        }
        for (const sheet of [LobbyBrowser, MatchConfigModal, MatchResultsModal]) {
            vi.spyOn(sheet.prototype, 'createUI').mockImplementation(createUI);
        }
        vi.spyOn(MatchConfigModal.prototype, 'reset').mockImplementation(() => {});

        prepareForThemes = vi.fn();
        const deps = { phaserGame: {}, themeManager: { webglRenderer: { prepareForThemes } } };
        manager = new GameModeManager(deps);
        mode = new OnlineMultiplayerMode(deps);
        manager.registerMode(mode);
        mode.steamNetworking = new SteamNetworking();
        mode.steamNetworking.mockMode = false;
        mode.steamNetworking.getLobbies = vi.fn(async () => []);
        // Exercise the real polling interval without Steam IPC.
        drain = vi.spyOn(mode.steamNetworking, '_drainP2PPackets').mockResolvedValue();
    });

    afterEach(async () => {
        await mode.onDeactivate();
        mode.matchConfigModal?.destroy();
        mode.lobbyBrowser?.destroy();
        vi.useRealTimers();
        vi.unstubAllGlobals();
        vi.restoreAllMocks();
    });

    function subscriptions() {
        return [MULTIPLAYER_EVENTS.GAME_OVER, MULTIPLAYER_EVENTS.HOST_MIGRATED]
            .map((event) => eventBus.listenerCount(event));
    }

    it('retires a failed activation before retrying with the same transport', async () => {
        const before = subscriptions();
        prepareForThemes.mockImplementationOnce(() => { throw new Error('graphics unavailable'); });
        await expect(manager.activateMode(mode.getModeId())).rejects.toThrow('graphics unavailable');
        expect(manager.getCurrentMode()).toBeNull();
        await vi.advanceTimersByTimeAsync(1600);
        expect({
            active: mode.isActive, polls: drain.mock.calls.length, listeners: subscriptions(), sheets: mounted.size,
        }).toEqual({
            active: false, polls: 0, listeners: before, sheets: 0,
        });

        await manager.activateMode(mode.getModeId());
        await vi.advanceTimersByTimeAsync(160);
        expect(drain).toHaveBeenCalledTimes(10);
        expect(subscriptions()).toEqual(before.map((count) => count + 1));
        expect(getTopLayerElement()).toBe(mode.lobbyBrowser.container);
    });

    it('drops the create sheet and its keyboard scope when the mode changes', async () => {
        await manager.activateMode(mode.getModeId());
        mode.lobbyBrowser.showCreateMatchModal();
        expect(getTopLayerElement()).toBe(mode.matchConfigModal.container);
        await manager.deactivateCurrentMode();
        expect(getTopLayerElement()).toBeNull();
        expect(mounted.size).toBe(0);
        expect(vi.getTimerCount()).toBe(0);
    });
});
