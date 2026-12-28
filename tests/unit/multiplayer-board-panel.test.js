import {
    afterEach, beforeEach, expect, it, vi,
} from 'vitest';
import { createBaseBoardScene } from '../../src/rendering/phaser/base-board-scene.js';
import { createBoardScene } from '../../src/rendering/phaser/board-scene.js';
import { createMultiplayerBoardScene } from '../../src/rendering/phaser/multiplayer/board-panel.js';

const phaser = { Scene: class {} };
const Base = createBaseBoardScene(phaser);
const Panel = createMultiplayerBoardScene(phaser);
const Solo = createBoardScene(phaser);

beforeEach(() => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

it.each([30, 60, 120, 144, 240, 400])('presents every frame Phaser delivers at %i Hz', (hz) => {
    const panel = new Panel('opponent');
    let presented;
    const update = vi.spyOn(Base.prototype, 'update').mockImplementation(() => {
        presented = panel.gameState.boardVersion;
    });
    const versions = [];
    for (let frame = 1; frame <= hz; frame++) {
        panel.gameState = { boardVersion: frame };
        panel.update((frame * 1000) / hz, 1000 / hz);
        versions.push(presented);
    }
    expect(update).toHaveBeenCalledTimes(hz);
    expect(versions).toEqual(Array.from({ length: hz }, (_, i) => i + 1));
});

it('skips unused garbage queries for the DOM sidebar and supports a legacy text label', () => {
    vi.spyOn(Base.prototype, 'syncFromGameState').mockImplementation(() => {});
    const panel = new Panel('opponent');
    panel.createHud();
    panel.getPendingGarbage = vi.fn(() => 3);
    panel.syncFromGameState({});
    expect(panel.getPendingGarbage).not.toHaveBeenCalled();
    panel.garbageText = { setText: vi.fn() };
    panel.syncFromGameState({});
    expect(panel.garbageText.setText).toHaveBeenCalledWith('GARBAGE 3');
});

function failRelease() {
    throw new Error('disposed by Phaser');
}

it.each([['solo', Solo], ['opponent', Panel]])('clears the %s blind layer on a round reset', (_, Scene) => {
    const scene = new Scene();
    const veil = { clear: vi.fn() };
    scene.graphicsLayers.blind = veil;
    scene.attachGraphicsLayerAliases();
    scene._blindReveals.push({ x: 2, y: 8, startedAt: 123 });
    scene._boardDirty = false;
    scene.clearBoard();
    expect(veil.clear).toHaveBeenCalledOnce();
    expect(scene._blindReveals).toEqual([]);
    expect(scene._boardDirty).toBe(true);
    expect(scene.blindGraphics).toBe(veil);
});

it('resets the other layers when one is already disposed', () => {
    const warning = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const scene = new Panel();
    scene.graphicsLayers.board = { clear: failRelease };
    scene.graphicsLayers.fx = { clear: vi.fn() };
    scene.clearBoard();
    expect(scene.graphicsLayers.fx.clear).toHaveBeenCalledOnce();
    expect(warning).toHaveBeenCalledOnce();
});

it.each([['solo', Solo], ['opponent', Panel]])('retires the %s board after an effect fails to close', (_, Scene) => {
    const warning = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const scene = new Scene();
    const effects = { cleanup: vi.fn(failRelease) };
    const style = { destroy: vi.fn() };
    const emitter = { destroy: vi.fn() };
    scene.effects = effects;
    scene.sharedEffects = effects;
    scene.gameState = { boardGrid: [] };
    scene.styleManager = style;
    scene._lifecycleActive = true;
    scene.activeParticleSystems.add({ destroy: failRelease });
    scene.activeParticleSystems.add(emitter);
    scene.scale = { off: vi.fn() };

    scene.shutdown();
    scene._handleDestroy();
    expect(scene.gameState).toBeNull();
    expect(scene.effects).toBeNull();
    expect(scene.sharedEffects).toBeNull();
    expect(scene.activeParticleSystems.size).toBe(0);
    expect(scene.scale.off).toHaveBeenCalledTimes(1);
    expect(effects.cleanup).toHaveBeenCalledTimes(1);
    expect(style.destroy).toHaveBeenCalledTimes(1);
    expect(emitter.destroy).toHaveBeenCalledTimes(1);
    expect(warning).toHaveBeenCalledTimes(2);
});

it('drops the rival HUD and garbage callback even if one label is already gone', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const panel = new Panel();
    const score = { destroy: vi.fn() };
    panel.labelText = { destroy: failRelease };
    panel.scoreText = score;
    panel.getPendingGarbage = vi.fn();
    panel.shutdown();
    panel.shutdown();
    expect(score.destroy).toHaveBeenCalledTimes(1);
    expect(panel.labelText).toBeNull();
    expect(panel.scoreText).toBeNull();
    expect(panel.getPendingGarbage).toBeNull();
});

it('clears every layer and timer even if a tween and the first layer fail to release', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const scene = new Solo();
    const timer = { destroy: vi.fn() };
    const blind = { destroy: vi.fn() };
    scene.tweens = { killAll: failRelease };
    scene.activeTimers.push(timer);
    scene.graphicsLayers.board = { destroy: failRelease };
    scene.graphicsLayers.blind = blind;
    scene.attachGraphicsLayerAliases();
    scene.shutdown();
    expect(timer.destroy).toHaveBeenCalledOnce();
    expect(blind.destroy).toHaveBeenCalledOnce();
    expect(scene.blindGraphics).toBeNull();
    expect(scene.boardGraphics).toBeNull();
    expect(Object.values(scene.graphicsLayers).every((layer) => layer === null)).toBe(true);
});
