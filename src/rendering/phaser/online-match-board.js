import Phaser from 'phaser';
import { createPhaserGame } from './game-boot.js';
import { applyPhaserFrameRate, phaserBoardRuntimeConfig } from './frame-rate-policy.js';
import { COLS, ROWS } from '../../core/constants.js';

// Creating a WebGL context can wait for work queued by a running theme.
// Boot before joining a timed lobby. Only the renderer and textures span rounds.
const renderers = new WeakMap();

function boardGame(mode, container, scene) {
    // Keep the local board resolution fixed and let CSS handle scaling.
    const width = COLS * 40;
    const height = ROWS * 40;
    return createPhaserGame(Phaser, {
        ...phaserBoardRuntimeConfig(mode.deps, Phaser.WEBGL),
        parent: container,
        width,
        height,
        transparent: true,
        // The mode owns input. A sleeping Phaser loop cannot drain DOM event queues.
        input: {
            keyboard: false, mouse: false, touch: false, gamepad: false,
        },
        scene,
        scale: {
            mode: Phaser.Scale.NONE, autoCenter: Phaser.Scale.NO_CENTER, width, height,
        },
        render: { pixelArt: true },
    });
}

function waitForBoot(game, owner, event = 'ready') {
    if (event === 'ready' && game.isRunning) return Promise.resolve();
    return new Promise((resolve, reject) => {
        let timeout;
        function cleanup() {
            clearTimeout(timeout);
            game.events.off(event, owner.cancel);
            owner.cancel = null;
        }
        owner.cancel = () => {
            cleanup();
            resolve();
        };
        timeout = setTimeout(() => {
            cleanup();
            reject(new Error('Online board renderer did not start'));
        }, 10000);
        game.events.once(event, owner.cancel);
    });
}

// Phaser links shaders on first draw, even when the game is already ready.
// Exercise the same flat graphics, sprite batches and game-over colour filter
// as the board, in one hidden frame before any peers are waiting for us.
function warmupScene() {
    return {
        key: 'OnlineBoardWarmup',
        create() {
            this.add.graphics().fillStyle(0xffffff).fillRect(0, 0, 1, 1);
            // Switching blend mode separates batches. Phaser specializes the
            // program for each texture count. All three textures are built in.
            const batch = (blend, textures) => {
                for (const key of textures) this.add.image(1, 1, key).setDisplaySize(1, 1).setBlendMode(blend);
            };
            batch(Phaser.BlendModes.NORMAL, ['__WHITE']);
            batch(Phaser.BlendModes.ADD, ['__WHITE', '__DEFAULT']);
            batch(Phaser.BlendModes.NORMAL, ['__WHITE', '__DEFAULT', '__MISSING']);
            this.cameras.main.filters?.internal?.addColorMatrix?.();
        },
    };
}

export function releaseOnlineRenderer(mode) {
    const renderer = renderers.get(mode);
    if (!renderer) return;
    renderers.delete(mode);
    renderer.cancel?.();
    const { game } = renderer;
    game.destroy(true);
    // Phaser defers destruction to its next step.
    if (game.isRunning) game.loop.wake();
}

export async function prepareOnlineRenderer(mode) {
    if (!mode.deps?.phaserGame || renderers.has(mode)) return;
    // A direct invite can bypass the menu's normal preparation.
    mode.deps.themeManager?.webglRenderer?.prepareForThemes?.();
    const container = document.getElementById('online-main-board');
    if (!container) return;
    try {
        const scene = warmupScene();
        const renderer = { game: boardGame(mode, container, scene) };
        renderers.set(mode, renderer);
        const { game } = renderer;
        await waitForBoot(game, renderer, 'postrender');
        if (renderers.get(mode) !== renderer) return;
        game.loop.sleep();
        game.scene.remove(scene.key);
        game.canvas.remove();
    } catch (error) {
        releaseOnlineRenderer(mode);
        // Keep spectating available. Players can retry the regular boot on match entry.
        console.warn('[OnlineMultiplayer] Could not prepare the board renderer', error);
    }
}

export async function createOnlineBoard(mode, stage) {
    const container = document.getElementById('online-main-board');
    if (!container) throw new Error('Main board container not found');
    container.innerHTML = '';
    document.getElementById('online-multiplayer-container')?.classList.remove('spectating');

    const { createBoardScene } = await import('./board-scene.js');
    if (mode._matchStage !== stage) return;

    const scene = createBoardScene(Phaser);
    const renderer = renderers.get(mode);
    if (renderer) {
        const { game } = renderer;
        mode.mainPhaserGame = game;
        container.appendChild(game.canvas);
        applyPhaserFrameRate(game, phaserBoardRuntimeConfig(mode.deps, Phaser.WEBGL).fps.limit);
        mode.mainBoardScene = game.scene.add('BoardScene', scene, true);
        game.loop.wake();
        return;
    }
    const game = boardGame(mode, container, scene);
    mode.mainPhaserGame = game;
    await waitForBoot(game, stage);
    if (mode._matchStage === stage) mode.mainBoardScene = game.scene.getScene('BoardScene');
}

export function disposeOnlineBoard(mode) {
    const stage = mode._matchStage;
    mode._matchStage = null;
    stage?.cancel?.();
    const game = mode.mainPhaserGame;
    mode.mainPhaserGame = null;
    mode.mainBoardScene = null;
    if (!game) return;
    if (game === renderers.get(mode)?.game) {
        game.loop.sleep();
        game.scene.remove('BoardScene');
        game.canvas.remove();
    } else {
        game.destroy(true);
    }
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
                <span class="sb-when-not-pad">Select a board to follow a player</span>
                <span class="sb-when-pad">
                    <kbd class="sb-kbd">&larr;</kbd> <kbd class="sb-kbd">&rarr;</kbd>
                    spotlight another player
                </span>
            </div>
        </div>
    `;
}
