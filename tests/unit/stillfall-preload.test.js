import {
    afterEach, expect, it, vi,
} from 'vitest';
import { GameModeManager } from '../../src/core/game-modes/GameModeManager.js';
import { stillfallProgress } from '../../src/core/stillfall/stillfall-progress.js';

vi.mock('../../src/core/game-modes/StillfallMode.js', () => ({ StillfallMode: class {} }));

afterEach(() => {
    stillfallProgress.restore([]);
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
});

it('restores solves on the menu and preserves later progress when the HUD attaches', async () => {
    const readSolves = vi.fn(() => '["first-fall"]');
    vi.stubGlobal('localStorage', {
        getItem: (key) => (key === 'serenity.stillfall.solved' ? readSolves() : null),
    });
    vi.stubGlobal('document', new EventTarget());
    const { restoreStillfallProgress } = await import('../../src/ui/stillfall/stillfall-saves.js');
    restoreStillfallProgress();
    expect(stillfallProgress.solvedIds()).toEqual(['first-fall']);
    stillfallProgress.restore(['first-fall', 'retired']);
    const { gameModeDependencies } = await import('../../src/ui/game-mode-dependencies.js');
    const listen = vi.spyOn(document, 'addEventListener');
    await gameModeDependencies({}).prepareStillfallHud();
    expect(listen).toHaveBeenCalledWith('keydown', expect.any(Function));
    const { installStillfallHud } = await import('../../src/ui/stillfall/stillfall-hud.js');
    const hud = installStillfallHud();
    expect(hud).toBeTruthy();
    expect(installStillfallHud()).toBe(hud);
    expect(listen.mock.calls.filter(([name]) => name === 'keydown')).toHaveLength(1);
    expect(stillfallProgress.solvedIds()).toEqual(['first-fall', 'retired']);
    expect(readSolves).toHaveBeenCalledOnce();
});

it('does not publish the mode until its HUD can receive the first puzzle', async () => {
    const ready = Promise.withResolvers();
    const prepareStillfallHud = vi.fn(() => ready.promise);
    const modes = new GameModeManager({ prepareStillfallHud });
    expect(prepareStillfallHud).not.toHaveBeenCalled();
    const first = modes.preloadMode('stillfall');
    const second = modes.preloadMode('stillfall');
    await vi.dynamicImportSettled();
    expect(prepareStillfallHud).toHaveBeenCalledOnce();
    expect(modes.getMode('stillfall')).toBeNull();
    ready.resolve();
    await Promise.all([first, second]);
    expect(modes.getMode('stillfall')).toBeTruthy();
    await modes.preloadMode('stillfall');
    expect(prepareStillfallHud).toHaveBeenCalledOnce();
});

it('can retry a failed HUD import without leaving a half-loaded mode', async () => {
    const prepareStillfallHud = vi.fn().mockRejectedValueOnce(new Error('missing chunk')).mockResolvedValueOnce();
    const modes = new GameModeManager({ prepareStillfallHud });
    await expect(modes.preloadMode('stillfall')).rejects.toThrow('missing chunk');
    expect(modes.getMode('stillfall')).toBeNull();
    await modes.preloadMode('stillfall');
    expect(modes.getMode('stillfall')).toBeTruthy();
    expect(prepareStillfallHud).toHaveBeenCalledTimes(2);
});
