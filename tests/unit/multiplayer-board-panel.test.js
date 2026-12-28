import {
    afterEach, beforeEach, expect, it, vi,
} from 'vitest';
import { createBaseBoardScene } from '../../src/rendering/phaser/base-board-scene.js';
import { createMultiplayerBoardScene } from '../../src/rendering/phaser/multiplayer/board-panel.js';

const phaser = { Scene: class {} };
const Base = createBaseBoardScene(phaser);
const Panel = createMultiplayerBoardScene(phaser);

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
