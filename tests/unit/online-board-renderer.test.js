import { EventEmitter } from 'node:events';
import Phaser from 'phaser';
import {
    afterEach, beforeEach, describe, expect, it, vi,
} from 'vitest';
import { OnlineMultiplayerMode } from '../../src/core/game-modes/OnlineMultiplayerMode.js';
import { disposeOnlineBoard, showSpectatorBoard } from '../../src/rendering/phaser/online-match-board.js';

vi.mock('phaser', () => ({
    default: {
        Game: vi.fn(),
        WEBGL: 2,
        Scale: { NONE: 1, NO_CENTER: 0 },
        BlendModes: { NORMAL: 0, ADD: 1 },
    },
}));
vi.mock('../../src/rendering/phaser/board-juice.js', () => ({ BoardJuice: vi.fn() }));
vi.mock('../../src/rendering/phaser/board-scene.js', () => ({ createBoardScene: () => vi.fn() }));

class Clock {
    constructor(game, { target, limit }) {
        this.targetFps = target;
        this.fpsLimit = limit;
        this.running = true;
        this.started = true;
        this.start = vi.fn();
        this.stop = vi.fn();
        this.destroy = vi.fn();
    }

    sleep() { this.running = false; }

    wake() { this.running = true; }
}

function gameDouble(config, started) {
    const scenes = new Map();
    return {
        canvas: { remove: vi.fn() },
        config,
        isRunning: started,
        loop: new Clock(null, config.fps),
        scene: {
            add(key, Scene) {
                if (scenes.has(key)) throw new Error('Duplicate scene');
                const scene = new Scene();
                scenes.set(key, scene);
                return scene;
            },
            remove: vi.fn((key) => scenes.delete(key)),
            getScene: (key) => scenes.get(key),
        },
        events: new EventEmitter(),
        destroy: vi.fn(),
    };
}

describe('online board renderer lifetime', () => {
    let mode;
    let slot;
    let game;
    let started;

    beforeEach(() => {
        started = true;
        game = null;
        slot = { appendChild: vi.fn() };
        vi.spyOn(console, 'log').mockImplementation(() => {});
        vi.stubGlobal('document', {
            getElementById: (id) => (id === 'online-main-board' ? slot : null),
            querySelector: () => null,
        });
        function Game(config) {
            game = gameDouble(config, started);
            const { events } = game;
            if (started) queueMicrotask(() => events.emit('postrender', {}));
            return game;
        }
        Phaser.Game.mockClear().mockImplementation(Game);
        mode = new OnlineMultiplayerMode({ phaserGame: {}, frameRateController: { targetFPS: 144 } });
        mode.steamNetworking = { mockMode: true, startP2PPolling: vi.fn(), stopP2PPolling: vi.fn() };
        mode.initializeLobbyUI = vi.fn();
        mode._ensureMatchResultsModal = vi.fn();
        mode.showLobbyBrowser = vi.fn();
        mode._clearLobbyRichPresence = vi.fn();
    });

    afterEach(async () => {
        await mode.onDeactivate();
        vi.unstubAllGlobals();
        vi.restoreAllMocks();
    });

    async function play() {
        const stage = {};
        mode._matchStage = stage;
        await mode._createMainBoard(stage);
        expect(mode.mainPhaserGame).toBe(game);
        expect(game.loop.running).toBe(true);
        expect(slot.appendChild).toHaveBeenLastCalledWith(game.canvas);
        expect(mode.mainBoardScene).toBe(game.scene.getScene('BoardScene'));
        expect(mode.mainBoardScene).toBeDefined();
        return mode.mainBoardScene;
    }

    it('prepares shared graphics before admission even when an invite bypasses the menu', async () => {
        const prepareForThemes = vi.fn();
        mode.deps.themeManager = { webglRenderer: { prepareForThemes } };
        await mode.onActivate();
        expect(prepareForThemes).toHaveBeenCalledBefore(Phaser.Game);
        expect(prepareForThemes).toHaveBeenCalledBefore(mode.showLobbyBrowser);
        await mode.onDeactivate();
    });

    it('boots ahead of the lobby, parks between rounds and starts each player with a clean scene', async () => {
        await mode.onActivate();
        expect(Phaser.Game).toHaveBeenCalledOnce();
        expect(Phaser.Game).toHaveBeenCalledBefore(mode.showLobbyBrowser);
        expect(game.config).toMatchObject({
            width: 400,
            height: 800,
            transparent: true,
            type: Phaser.WEBGL,
            render: { pixelArt: true },
            fps: { limit: 144 },
            audio: { noAudio: true },
            input: { keyboard: false },
        });
        expect(game.loop.running).toBe(false);
        expect(mode.mainPhaserGame).toBeNull();
        const first = await play();
        disposeOnlineBoard(mode);
        expect(game.scene.remove).toHaveBeenCalledWith('BoardScene');
        expect(game.scene.getScene('BoardScene')).toBeUndefined();
        expect(game.loop.running).toBe(false);
        expect(game.destroy).not.toHaveBeenCalled();
        showSpectatorBoard(mode);
        expect(mode.mainPhaserGame).toBeNull();
        expect(game.loop.running).toBe(false);

        mode.deps.frameRateController.targetFPS = 120;
        const second = await play();
        expect(second).not.toBe(first);
        expect(game.loop.fpsLimit).toBe(120);
        expect(Phaser.Game).toHaveBeenCalledOnce();
        await mode.onDeactivate();
        expect(game.destroy).toHaveBeenCalledExactlyOnceWith(true);
        // Phaser processes destroy on the next step, including when leaving a parked lobby.
        expect(game.loop.running).toBe(true);
    });

    it('waits for Phaser to boot before publishing the browser and releases an unused game', async () => {
        started = false;
        const activation = mode.onActivate();
        await vi.waitFor(() => expect(game).toBeTruthy());
        expect(mode.showLobbyBrowser).not.toHaveBeenCalled();
        game.events.emit('ready');
        game.isRunning = true;
        await Promise.resolve();
        expect(mode.showLobbyBrowser).not.toHaveBeenCalled();
        expect(game.loop.running).toBe(true);
        game.events.emit('postrender', {});
        await activation;
        expect(game.events.listenerCount('postrender')).toBe(0);
        expect(game.scene.remove).toHaveBeenCalledExactlyOnceWith(game.config.scene.key);
        expect(mode.showLobbyBrowser).toHaveBeenCalledOnce();
        expect(game.loop.running).toBe(false);
        await mode.onDeactivate();
        expect(game.destroy).toHaveBeenCalledExactlyOnceWith(true);
        expect(game.loop.running).toBe(true);
    });

    it('primes the board and effect programs without loading any player state', async () => {
        await mode.onActivate();
        const addColorMatrix = vi.fn();
        const setBlendMode = vi.fn();
        const image = vi.fn(() => ({ setDisplaySize: () => ({ setBlendMode }) }));
        const fillRect = vi.fn();
        const graphics = vi.fn(() => ({ fillStyle: () => ({ fillRect }) }));
        game.config.scene.create.call({
            add: { graphics, image },
            cameras: { main: { filters: { internal: { addColorMatrix } } } },
        });
        expect(fillRect).toHaveBeenCalledOnce();
        expect(image).toHaveBeenCalledTimes(6);
        expect(new Set(image.mock.calls.map((args) => args[2])).size).toBe(3);
        expect(setBlendMode.mock.calls.map(([blend]) => blend)).toEqual([0, 1, 1, 0, 0, 0]);
        expect(addColorMatrix).toHaveBeenCalledOnce();
        expect(mode.mainBoardScene).toBeNull();
    });

    it('lets spectators through after a failed boot and retries when a board is needed', async () => {
        vi.useFakeTimers();
        vi.spyOn(console, 'warn').mockImplementation(() => {});
        started = false;
        try {
            const activation = mode.onActivate();
            await vi.advanceTimersByTimeAsync(10000);
            await activation;
            expect(mode.showLobbyBrowser).toHaveBeenCalledOnce();
            const failed = game;
            expect(failed.destroy).toHaveBeenCalledExactlyOnceWith(true);
            expect(failed.events.listenerCount('ready')).toBe(0);
            expect(failed.events.listenerCount('postrender')).toBe(0);
            started = true;
            const stage = {};
            mode._matchStage = stage;
            await mode._createMainBoard(stage);
            expect(Phaser.Game).toHaveBeenCalledTimes(2);
            expect(mode.mainPhaserGame).not.toBe(failed);
            expect(mode.mainPhaserGame).toBe(game);
            disposeOnlineBoard(mode);
            expect(game.destroy).toHaveBeenCalledExactlyOnceWith(true);
        } finally {
            vi.useRealTimers();
        }
    });

    it('retires a pending boot without letting a late callback reach a new activation', async () => {
        started = false;
        const activation = mode.onActivate();
        await vi.waitFor(() => expect(game).toBeTruthy());
        const old = game;
        await mode.onDeactivate();
        await activation;
        expect(old.events.listenerCount('ready')).toBe(0);
        expect(old.events.listenerCount('postrender')).toBe(0);
        expect(old.destroy).toHaveBeenCalledExactlyOnceWith(true);
        expect(mode.showLobbyBrowser).not.toHaveBeenCalled();
        started = true;
        await mode.onActivate();
        await play();
        old.events.emit('ready');
        old.events.emit('postrender', {});
        expect(mode.mainPhaserGame).not.toBe(old);
        expect(game.loop.running).toBe(true);
        expect(mode.showLobbyBrowser).toHaveBeenCalledOnce();
    });
});
