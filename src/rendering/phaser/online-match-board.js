import Phaser from 'phaser';
import { phaserBoardRuntimeConfig } from './frame-rate-policy.js';
import { COLS, ROWS } from '../../core/constants.js';

// One Phaser game per local board. A return or rematch can interrupt
// either the scene import or the interval between boot and ready.
export async function createOnlineBoard(mode, stage) {
    const container = document.getElementById('online-main-board');
    if (!container) throw new Error('Main board container not found');
    container.innerHTML = '';
    document.getElementById('online-multiplayer-container')?.classList.remove('spectating');

    const { createBoardScene } = await import('./board-scene.js');
    if (mode._matchStage !== stage) return;

    // Keep the local board resolution fixed and let CSS handle scaling.
    const width = COLS * 40;
    const height = ROWS * 40;
    const game = new Phaser.Game({
        ...phaserBoardRuntimeConfig(mode.deps, Phaser.WEBGL),
        parent: container,
        width,
        height,
        transparent: true,
        scene: createBoardScene(Phaser),
        scale: {
            mode: Phaser.Scale.NONE, autoCenter: Phaser.Scale.NO_CENTER, width, height,
        },
        render: { pixelArt: true },
    });
    mode.mainPhaserGame = game;
    await new Promise((resolve) => {
        function ready() {
            stage.cancel = null;
            resolve();
        }
        stage.cancel = () => {
            game.events.off('ready', ready);
            ready();
        };
        if (game.isRunning) ready();
        else game.events.once('ready', ready);
    });
    if (mode._matchStage === stage) mode.mainBoardScene = game.scene.getScene('BoardScene');
}

export function disposeOnlineBoard(mode) {
    const stage = mode._matchStage;
    mode._matchStage = null;
    stage?.cancel?.();
    const game = mode.mainPhaserGame;
    mode.mainPhaserGame = null;
    mode.mainBoardScene = null;
    game?.destroy(true);
}

export function showSpectatorBoard(mode) {
    const container = document.getElementById('online-main-board');
    if (!container) return;
    mode.mainBoardScene = null;
    mode.mainPhaserGame = null;
    // A spectator has no local board → flag the layout so local-only chrome (the
    // own-stats bar, which would just show zeros) is hidden via CSS.
    document.getElementById('online-multiplayer-container')?.classList.add('spectating');
    // A spectator has no board of its own — turn the main board into a "spotlight" that
    // shows ONE selected player at full size. The OpponentWatchManager drives the canvas
    // (setSpotlight, wired in _createOpponentBoards); clicking a mini-board picks who.
    container.innerHTML = `
        <div class="spectator-spotlight">
            <div class="spectator-spotlight-header">
                <span class="spectator-spotlight-eye">Watching</span>
                <span class="spectator-spotlight-name">Pick a board</span>
                <span class="spectator-spotlight-frags"></span>
            </div>
            <div class="spectator-spotlight-stage">
                <div class="spectator-spotlight-board-row">
                    <div class="garbage-indicator spectator-spotlight-garbage">
                        <div class="garbage-fill"></div>
                        <div class="garbage-segments"></div>
                        <div class="garbage-glow"></div>
                    </div>
                    <canvas class="spectator-spotlight-canvas"></canvas>
                </div>
            </div>
            <div class="spectator-spotlight-hint">
                <span class="sb-when-not-pad">Click a board on the left to spotlight a player</span>
                <span class="sb-when-pad">
                    <kbd class="sb-kbd">&larr;</kbd> <kbd class="sb-kbd">&rarr;</kbd>
                    spotlight another player
                </span>
            </div>
        </div>
    `;
}
