import {
    afterEach, beforeEach, describe, expect, it, vi,
} from 'vitest';
import { piecePool } from '../../src/utils/object-pool.js';
import { GameModeManager } from '../../src/core/game-modes/GameModeManager.js';
import { SinglePlayerMode } from '../../src/core/game-modes/SinglePlayerMode.js';
import { StillfallMode } from '../../src/core/game-modes/StillfallMode.js';
import { InfinityMode } from '../../src/core/game-modes/InfinityMode.js';
import { InputController } from '../../src/ui/controls.js';
import { GamepadController } from '../../src/ui/gamepad-controller.js';
import { FIXED_TICK_MS } from '../../src/core/fixed-tick-clock.js';

vi.mock('../../src/rendering/phaser/board-juice.js', () => ({ BoardJuice: class {} }));
vi.mock('../../src/ui/infinity/InfinityMinimap.js', () => ({
    InfinityMinimap: class {
        container = { addEventListener() {} };
        show() {}
        update() {}
        destroy() {}
    },
}));
vi.mock('../../src/ui/infinity/InfinityHUD.js', () => ({
    InfinityHUD: class {
        show() {}
        update() {}
        destroy() {}
    },
}));

// Exercise real session, input and ascent lifetimes. Replace the DOM, Phaser
// and frame delivery so this runs without a display or an active player profile.
function sessions() {
    const settings = { backgroundMode: 'Static', effectQuality: 'high', dasDelay: 100, dasInterval: 40 };
    const dependencies = {
        frameRateController: {
            isRunning: false,
            startHybridLoop(logic) { this.logic = logic; this.isRunning = true; },
            stopHybridLoop() { this.logic = null; this.isRunning = false; },
            pauseHybridLoop() {},
            resumeHybridLoop() {},
        },
        gamepadController: new GamepadController(),
        inputController: new InputController(),
        settingsManager: { get: () => settings },
        soundManager: { sfxPlayer: {} },
        themeManager: { activeThemeName: 'Static' },
    };
    const manager = new GameModeManager(dependencies);
    const solo = new SinglePlayerMode(dependencies);
    const infinity = new InfinityMode(dependencies);
    const stillfall = new StillfallMode(dependencies);
    stillfall._startGameLoop = () => {}; // Stillfall uses the browser RAF path.
    for (const mode of [solo, infinity, stillfall]) {
        manager.registerMode(mode);
        for (const key of ['_refreshNextQueue', '_updateStats', '_preparePhaserScene', '_initBoardJuice',
            '_startPhaserBoardScene', '_applyEffectQuality', '_clearPhaserBoard', '_enableScrollExploration']) {
            mode[key] = () => {};
        }
    }
    return { manager, solo, infinity, stillfall, ...dependencies };
}

describe('cached modes sharing a local play surface', () => {
    beforeEach(() => {
        vi.spyOn(console, 'log').mockImplementation(() => {});
        vi.useFakeTimers();
        const active = new Set();
        vi.stubGlobal('document', {
            getElementById: () => null,
            querySelector: () => null,
            active,
            addEventListener: (key, fn) => active.add(fn),
            removeEventListener: (key, fn) => active.delete(fn),
        });
        vi.stubGlobal('window', {
            location: { search: '?fixedTick=1' },
            localStorage: { getItem: () => null },
            matchMedia: () => ({ matches: false }),
        });
    });
    afterEach(() => {
        vi.useRealTimers();
        vi.restoreAllMocks();
        vi.unstubAllGlobals();
    });

    it.each(['solo', 'infinity', 'stillfall'])('keeps %s playable when reselected during a running exit', async (key) => {
        const session = sessions();
        const { manager } = session;
        const mode = session[key];
        await manager.activateMode(mode.getModeId());
        await manager.startCurrentMode({ seed: 127 });
        const exit = manager.deactivateCurrentMode();
        const enter = manager.activateMode(mode.getModeId());
        await Promise.all([exit, enter]);
        expect(manager.getCurrentMode()?.getModeId()).toBe(mode.getModeId());
        expect(mode.isActive).toBe(true);
        await manager.startCurrentMode({ seed: 128 });
        expect(mode.gameState.currentPiece).toBeTruthy();
        expect(mode._activeSession.generation).toBe(2);
        await manager.cleanup();
        expect(document.active.size).toBe(0);
        expect(vi.getTimerCount()).toBe(0);
    });

    it('does not open a superseded board while the previous run drains', async () => {
        const { manager, solo, infinity, stillfall } = sessions();
        const activate = vi.spyOn(infinity, 'onActivate');
        await manager.activateMode(solo.getModeId());
        await manager.startCurrentMode({ seed: 33 });
        const exit = manager.deactivateCurrentMode();
        const skipped = manager.activateMode(infinity.getModeId());
        const last = manager.activateMode(stillfall.getModeId());
        await Promise.all([exit, skipped, last]);
        expect(activate).not.toHaveBeenCalled();
        expect(manager.getCurrentMode()).toBe(stillfall);
        expect(stillfall.isActive).toBe(true);
        await manager.cleanup();
    });

    it('retires old loops, timers and inputs across 500 switches and 1,002 restarts', async () => {
        const { manager, solo, infinity, frameRateController, inputController, gamepadController } = sessions();
        let stale;
        const activePieces = piecePool.active.size;
        for (let i = 0; i <= 500; i++) {
            const mode = i % 2 ? infinity : solo;
            await manager.activateMode(mode.getModeId());
            for (let j = 0; j < 3; j++) {
                await manager.startCurrentMode({ seed: i * 3 + j });
                expect(mode.isRunning).toBe(true);
                expect(mode.gameState.currentPiece).toBeTruthy();
                const before = mode.gameState.simFrame;
                stale?.(1000, FIXED_TICK_MS);
                expect(mode.gameState.simFrame).toBe(before);
                stale = frameRateController.logic;
                stale(1000, FIXED_TICK_MS);
                expect(mode.gameState.simFrame).toBe(before + 1);
                await manager.stopCurrentMode();
                expect(frameRateController.isRunning).toBe(false);
                expect(piecePool.active.size).toBe(activePieces);
                expect(inputController.fixedTickInputAdapter).toBeNull();
                expect(gamepadController.fixedTickInputAdapter).toBeNull();
            }
        }
        await manager.cleanup();
        expect(vi.getTimerCount()).toBe(0);
        expect(document.active.size).toBe(0);
        expect(solo.gameState).toBeNull();
        expect(infinity.gameState).toBeNull();
    });
});
