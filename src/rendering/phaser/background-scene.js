import { ThemeManager } from '../../themes/theme-manager.js';

let cachedBackgroundScene = null;
let cachedPhaserRef = null;

/**
 * Create the background scene for Phaser 4.
 * Coordinates WebGL theme renderer with Phaser update loop.
 *
 * @param {typeof Phaser} phaserLib - Phaser 4 library reference
 * @returns {typeof Phaser.Scene} - BackgroundScene class
 */
export function createBackgroundScene(
    phaserLib = typeof window !== 'undefined' ? window.Phaser : null,
) {
    const PhaserRef = phaserLib;

    // Validate Phaser 4 availability
    if (!PhaserRef?.Scene) {
        throw new Error(
            '[BackgroundScene] Phaser 4 is not available. Ensure Phaser is imported before creating scenes.',
        );
    }

    // Return cached class if already created (performance optimization)
    if (cachedBackgroundScene && cachedPhaserRef === PhaserRef) {
        console.log('[BackgroundScene] Returning cached class');
        return cachedBackgroundScene;
    }

    console.log('[BackgroundScene] Creating new Phaser 4 scene class');

    class BackgroundScene extends PhaserRef.Scene {
        constructor() {
            super({ key: 'BackgroundScene' });

            this.webglRenderer = null;
            this.themeManager = null;
            this._releaseDriver = null;
            this.effectQuality = 'High';
            this.targetFrameRate = 60;
            this.targetFrameTime = 1000 / this.targetFrameRate;
            this.accumulatedTime = 0;
        }

        /**
         * Phaser 4 lifecycle: initialize scene data
         * Called when scene starts, receives data from scene.start()
         * @param {Object} data - Initialization data
         */
        init(data) {
            this._releaseDriver?.();
            this.webglRenderer = data?.webglRenderer || null;
            this.themeManager = data?.themeManager || null;
            this.effectQuality = data?.effectQuality || 'High';
            this.setTargetFrameRate(data?.targetFrameRate);

            console.log('[BackgroundScene] Initialized', {
                hasRenderer: !!this.webglRenderer,
                hasThemeManager: !!this.themeManager,
                quality: this.effectQuality,
                targetFrameRate: this.targetFrameRate,
            });
        }

        setTargetFrameRate(targetFrameRate) {
            if (targetFrameRate === 0) {
                this.targetFrameRate = 0;
                this.targetFrameTime = 0;
                this.accumulatedTime = 0;
                return;
            }

            const nextTarget = Number.isFinite(targetFrameRate) && targetFrameRate > 0
                ? targetFrameRate
                : 60;
            this.targetFrameRate = Math.max(30, nextTarget);
            this.targetFrameTime = 1000 / this.targetFrameRate;
            this.accumulatedTime = 0;
        }

        /**
         * Phaser 4 lifecycle: create scene objects
         * Sets up WebGL renderer integration with Phaser update loop
         */
        create() {
            if (this._releaseDriver) return;
            if (!this.webglRenderer) {
                console.warn(
                    '[BackgroundScene] No WebGL renderer provided. Scene will remain idle.',
                );
                return;
            }

            // A stopped scene can start again before Phaser destroys it. Retire
            // both hooks together and only release this run's driver. The app
            // owns the renderer itself, including its shared GPU resources.
            const { events, webglRenderer } = this;
            const release = () => {
                if (this._releaseDriver !== release) return;
                this._releaseDriver = null;
                events.off('shutdown', release);
                events.off('destroy', release);
                this.webglRenderer = null;
                this.themeManager = null;
                try {
                    webglRenderer.enableExternalRenderLoop(false);
                    webglRenderer.stop();
                } catch (error) {
                    console.error('[BackgroundScene] Failed to stop renderer:', error);
                }
            };
            this._releaseDriver = release;
            events.once('shutdown', release);
            events.once('destroy', release);
            try {
                // Enable external render loop (Phaser drives the WebGL renderer)
                this.webglRenderer.enableExternalRenderLoop(true);

                // Apply quality settings to renderer
                if (typeof this.webglRenderer.setEffectQuality === 'function') {
                    this.webglRenderer.setEffectQuality(this.effectQuality);
                }

                // Start WebGL renderer
                this.webglRenderer.start();

                // Connect theme manager to renderer
                if (this.themeManager instanceof ThemeManager) {
                    this.themeManager.webglRenderer = this.webglRenderer;
                }

                console.log('[BackgroundScene] Created successfully, WebGL renderer active');
            } catch (error) {
                release();
                console.error('[BackgroundScene] Failed to create scene:', error);
            }
        }

        /**
         * Phaser 4 lifecycle: update loop
         * Called every frame, drives WebGL renderer
         * Throttled based on the active desktop frame-rate settings.
         */
        update(time, delta) {
            if (!this.webglRenderer) return;

            if (this.targetFrameTime <= 0) {
                try {
                    this.webglRenderer.renderFrame();
                } catch (error) {
                    console.error('[BackgroundScene] Error in update loop:', error);
                }
                return;
            }

            this.accumulatedTime += delta;

            if (this.accumulatedTime >= this.targetFrameTime) {
                try {
                    this.webglRenderer.renderFrame();
                    this.accumulatedTime %= this.targetFrameTime; // Keep remainder
                } catch (error) {
                    console.error('[BackgroundScene] Error in update loop:', error);
                }
            }
        }
    }

    cachedBackgroundScene = BackgroundScene;
    cachedPhaserRef = PhaserRef;
    return BackgroundScene;
}
