import {
    afterEach, describe, expect, it, vi,
} from 'vitest';
import { LocalMultiplayerMode } from '../../src/core/game-modes/LocalMultiplayerMode.js';
import { GameModeManager } from '../../src/core/game-modes/GameModeManager.js';
import { dismissCinematicLoadingOverlay } from '../../src/ui/cinematic-loading-overlay.js';

vi.mock('phaser', () => ({ default: {} }));
vi.mock('../../src/rendering/phaser/board-juice.js', () => ({ BoardJuice: vi.fn() }));
vi.mock('../../src/ui/local-match-config-modal.js', () => ({
    LocalMatchConfigModal: class {
        show = vi.fn();

        hide = vi.fn();

        destroy = vi.fn();
    },
}));
vi.mock('../../src/ui/cinematic-loading-overlay.js', () => ({
    dismissCinematicLoadingOverlay: vi.fn(),
}));

describe('local match exit during loading', () => {
    afterEach(() => {
        vi.unstubAllGlobals();
        vi.resetAllMocks();
        vi.restoreAllMocks();
    });

    async function exitWhileLoading() {
        vi.stubGlobal('document', { body: { classList: { remove: vi.fn() } } });
        const manager = new GameModeManager({});
        const mode = new LocalMultiplayerMode({});
        manager.registerMode(mode);
        await manager.activateMode(mode.getModeId());
        const original = mode.configModal;
        mode.matchStartLoadingOverlay = {};
        let release;
        const fading = new Promise((resolve) => { release = resolve; });
        let entered;
        const ready = new Promise((resolve) => { entered = resolve; });
        dismissCinematicLoadingOverlay.mockImplementation(() => {
            entered();
            return fading;
        });
        const closing = manager.deactivateCurrentMode();
        await ready;
        expect(mode.isActive).toBe(false);
        return {
            manager, mode, original, closing, release,
        };
    }

    it('does not destroy the next local setup sheet when the old cover finishes fading', async () => {
        const {
            manager, mode, original, closing, release,
        } = await exitWhileLoading();
        const reopening = manager.activateMode(mode.getModeId());
        await Promise.resolve();
        release();
        await Promise.all([closing, reopening]);
        expect(manager.getCurrentMode()).toBe(mode);
        expect(mode.isActive).toBe(true);
        expect(original.destroy).toHaveBeenCalledOnce();
        expect(mode.configModal).not.toBeNull();
        expect(mode.configModal).not.toBe(original);
        expect(mode.configModal.show).toHaveBeenCalledOnce();
        expect(mode.configModal.destroy).not.toHaveBeenCalled();
    });

    it('lets only the last selection use the stage once the local setup has finished closing', async () => {
        const {
            manager, mode, original, closing, release,
        } = await exitWhileLoading();
        const activate = vi.spyOn(mode, 'onActivate');
        const next = {
            getModeId: () => 'next',
            getDisplayName: () => 'Next',
            onActivate: vi.fn(),
        };
        manager.registerMode(next);
        const first = manager.activateMode(mode.getModeId());
        const second = manager.activateMode(next.getModeId());
        release();
        await Promise.all([first, second, closing]);
        expect(activate).not.toHaveBeenCalled();
        expect(original.destroy).toHaveBeenCalledOnce();
        expect(manager.getCurrentMode()).toBe(next);
        expect(next.onActivate).toHaveBeenCalledOnce();
        expect(original.destroy.mock.invocationCallOrder[0]).toBeLessThan(next.onActivate.mock.invocationCallOrder[0]);
    });
});
