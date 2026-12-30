/**
 * @fileoverview FrameRateController - manages FPS limiting, VSync state, and statistics.
 * Provides hybrid loop support for high FPS targets that exceed monitor refresh rate.
 * Uses setTimeout for game logic updates and requestAnimationFrame for rendering.
 */

export class FrameRateController {
    constructor() {
        this.targetFPS = 60;
        this.vsyncEnabled = true;
        this.monitorRefreshRate = 60; // Assumed default, will be detected

        this.frameInterval = this.targetFPS > 0 ? 1000 / this.targetFPS : 0;
        this.lastFrameTime = performance.now();
        this.lastProcessedTime = this.lastFrameTime;

        this.lastStatsUpdate = this.lastFrameTime;
        this.frameCount = 0;
        this.actualFPS = 0;
        this.fpsHistory = [];
        this.maxFPSHistory = 120;
        this.fpsHistoryStats = { average: 0, min: 0, max: 0 };

        // Hybrid loop state
        this.isRunning = false;
        this.logicTimeoutId = null;
        this.logicPaused = false;
        this.renderAnimationId = null;
        this._logicDriver = null;
        this._renderDriver = null;
        this.lastLogicTime = 0;
        this.lastRenderTime = 0;
        this.accumulator = 0;
        this.logicUpdatesPerSecond = 0;
        this.lastLogicStatsUpdate = 0;
        this.logicUpdateCount = 0;

        // Callbacks
        this.updateCallback = null;
        this.renderCallback = null;

        this.refreshRateDetectionToken = 0;

        // Detect monitor refresh rate
        this._detectMonitorRefreshRate();
    }

    /**
     * Attempt to detect the monitor's refresh rate
     * @private
     */
    async _detectMonitorRefreshRate() {
        if (typeof window === 'undefined') return;

        const detectionToken = ++this.refreshRateDetectionToken;
        const electronRate = await this._detectElectronRefreshRate();
        if (detectionToken !== this.refreshRateDetectionToken) return;

        if (electronRate) {
            this.monitorRefreshRate = electronRate;
            console.log(`[FrameRate] Detected monitor refresh rate from display metadata: ${this.monitorRefreshRate}Hz`);
            return;
        }

        this._measureRefreshRateWithRaf(detectionToken);
    }

    async _detectElectronRefreshRate() {
        const getDisplays = window.electronAPI?.getDisplays || window.electronDisplay?.getDisplays;
        if (typeof getDisplays !== 'function') {
            return null;
        }

        try {
            const displays = await getDisplays();
            if (!Array.isArray(displays) || displays.length === 0) {
                return null;
            }

            const selectedDisplay = this._pickDisplayForWindow(displays);
            return this._normalizeRefreshRate(selectedDisplay?.displayFrequency);
        } catch (error) {
            console.warn('[FrameRate] Unable to read display refresh rate from Electron:', error);
            return null;
        }
    }

    _pickDisplayForWindow(displays) {
        const fallback = displays.find((display) => Number.isFinite(display?.displayFrequency)) || displays[0];
        const screenX = Number(window.screenX ?? window.screenLeft ?? 0);
        const screenY = Number(window.screenY ?? window.screenTop ?? 0);
        const width = Number(window.outerWidth ?? window.innerWidth ?? 0);
        const height = Number(window.outerHeight ?? window.innerHeight ?? 0);
        const centerX = screenX + width / 2;
        const centerY = screenY + height / 2;

        return displays.find((display) => {
            const bounds = display?.bounds;
            if (!bounds) return false;
            return centerX >= bounds.x
                && centerX < bounds.x + bounds.width
                && centerY >= bounds.y
                && centerY < bounds.y + bounds.height;
        }) || fallback;
    }

    _normalizeRefreshRate(value) {
        const measuredRate = Math.round(Number(value));
        if (!Number.isFinite(measuredRate) || measuredRate <= 0) {
            return null;
        }

        if (measuredRate >= 55 && measuredRate <= 65) return 60;
        if (measuredRate >= 110 && measuredRate <= 130) return 120;
        if (measuredRate >= 135 && measuredRate <= 150) return 144;
        if (measuredRate >= 155 && measuredRate <= 170) return 165;
        if (measuredRate >= 230 && measuredRate <= 250) return 240;
        return measuredRate;
    }

    _measureRefreshRateWithRaf(detectionToken) {
        let frameCount = 0;
        let ignoredFrames = 0;
        let startTime = 0;
        let previousTimestamp = 0;
        const warmupFrames = 5;
        const sampleFrames = 60;
        const frameDeltas = [];

        const measureFrame = (timestamp) => {
            if (detectionToken !== this.refreshRateDetectionToken) return;

            if (ignoredFrames < warmupFrames) {
                ignoredFrames++;
                previousTimestamp = timestamp;
                requestAnimationFrame(measureFrame);
                return;
            }

            if (frameCount === 0) {
                startTime = timestamp;
            } else {
                frameDeltas.push(timestamp - previousTimestamp);
            }

            previousTimestamp = timestamp;
            frameCount++;

            if (frameCount >= sampleFrames) {
                const elapsed = timestamp - startTime;
                const sortedDeltas = frameDeltas
                    .filter((delta) => delta > 0 && delta < 100)
                    .sort((a, b) => a - b);
                const medianDelta = sortedDeltas[Math.floor(sortedDeltas.length / 2)];
                const measuredRate = medianDelta
                    ? Math.round(1000 / medianDelta)
                    : Math.round(((frameCount - 1) * 1000) / Math.max(elapsed, 1));
                const normalizedRate = this._normalizeRefreshRate(measuredRate);

                if (!normalizedRate || measuredRate < 30) {
                    this.monitorRefreshRate = 60;
                    console.log(`[FrameRate] Refresh-rate sample (${measuredRate}Hz) looked throttled. Using 60Hz fallback.`);
                } else {
                    this.monitorRefreshRate = normalizedRate;
                }

                console.log(`[FrameRate] Detected monitor refresh rate: ${this.monitorRefreshRate}Hz (measured: ${measuredRate})`);
                return;
            }
            requestAnimationFrame(measureFrame);
        };

        requestAnimationFrame(measureFrame);
    }

    /**
     * Check if hybrid mode is needed (target FPS exceeds monitor rate)
     * @returns {boolean}
     */
    needsHybridMode() {
        if (this.targetFPS <= 0) return true; // Unlimited
        return this.targetFPS > this.monitorRefreshRate;
    }

    /**
     * Set the desired FPS cap. A value of 0 disables the cap (unlimited).
     * @param {number} fps
     */
    setTargetFPS(fps) {
        if (typeof fps !== 'number' || Number.isNaN(fps) || fps < 0) {
            console.warn('[FrameRate] Invalid FPS value, ignoring:', fps);
            return;
        }

        this.targetFPS = fps;
        this.frameInterval = fps > 0 ? 1000 / fps : 0;
        console.log(`[FrameRate] Target FPS set to ${fps === 0 ? 'Unlimited' : fps}`);
    }

    /**
     * Update VSync preference.
     * @param {boolean} enabled
     */
    setVSync(enabled) {
        this.vsyncEnabled = !!enabled;
        console.log(`[FrameRate] VSync ${this.vsyncEnabled ? 'enabled' : 'disabled'}`);
    }

    /**
     * Determine whether the current frame should be processed based on the FPS cap.
     * Call this at the start of a render loop to optionally skip work.
     * @param {number} [currentTime=performance.now()]
     * @returns {boolean} True if frame should be processed.
     */
    shouldProcessFrame(currentTime = performance.now()) {
        if (this.targetFPS <= 0) {
            this.lastProcessedTime = currentTime;
            return true;
        }

        const delta = currentTime - this.lastProcessedTime;
        if (delta < this.frameInterval) {
            return false;
        }

        this.lastProcessedTime = currentTime;
        return true;
    }

    /**
     * Record that a frame has been processed and update FPS statistics.
     * @param {number} [currentTime=performance.now()]
     * @returns {{current:number, average:number, min:number, max:number}}
     */
    recordFrame(currentTime = performance.now()) {
        this.lastFrameTime = currentTime;

        this.frameCount += 1;

        const elapsedSinceStats = currentTime - this.lastStatsUpdate;
        if (elapsedSinceStats >= 1000) {
            this.actualFPS = Math.round((this.frameCount * 1000) / elapsedSinceStats);
            this.frameCount = 0;
            this.lastStatsUpdate = currentTime;

            if (this.actualFPS > 0) {
                this.fpsHistory.push(this.actualFPS);
                if (this.fpsHistory.length > this.maxFPSHistory) {
                    this.fpsHistory.shift();
                }
                let sum = 0;
                let min = Infinity;
                let max = -Infinity;
                for (const value of this.fpsHistory) {
                    sum += value;
                    min = Math.min(min, value);
                    max = Math.max(max, value);
                }
                this.fpsHistoryStats = {
                    average: Math.round(sum / this.fpsHistory.length), min, max,
                };
            }
        }

        return this.getStats();
    }

    /**
     * Reset accumulated FPS statistics.
     */
    resetStats() {
        this.frameCount = 0;
        this.actualFPS = 0;
        this.lastStatsUpdate = performance.now();
        this.fpsHistory = [];
        this.fpsHistoryStats = { average: 0, min: 0, max: 0 };
    }

    /**
     * Return current FPS metrics.
     * @returns {{current:number, average:number, min:number, max:number, logicUPS:number}}
     */
    getStats() {
        const hasHistory = this.fpsHistory.length > 0;
        const current = this.actualFPS || this.fpsHistory[this.fpsHistory.length - 1] || 0;

        return {
            current,
            average: hasHistory ? this.fpsHistoryStats.average : current,
            min: hasHistory ? this.fpsHistoryStats.min : current,
            max: hasHistory ? this.fpsHistoryStats.max : current,
            logicUPS: this.logicUpdatesPerSecond, // Logic updates per second (for hybrid mode)
        };
    }

    /**
     * Start the hybrid game loop
     * @param {Function} updateFn - Game logic update function (called at target FPS)
     * @param {Function} renderFn - Render function (called at monitor refresh rate)
     * @param {{displaySynced?: boolean}} [options] displaySynced runs the logic in the render
     *   frame, once per display refresh, instead of on its own timer: a timer not locked to the
     *   display gives each shown frame 0, 1 or 2 updates, which reads as judder (Odyssey audit
     *   2026-10-18). Pause, resume and stop behave the same.
     */
    startHybridLoop(updateFn, renderFn, { displaySynced = false } = {}) {
        if (this.isRunning) {
            console.warn('[FrameRate] Hybrid loop already running');
            return;
        }

        this.updateCallback = updateFn;
        this.renderCallback = renderFn;
        this.displaySynced = displaySynced === true;
        this.isRunning = true;
        this.logicPaused = false;
        this.lastLogicTime = performance.now();
        this.lastRenderTime = this.lastLogicTime;
        this.accumulator = 0;
        this.logicUpdateCount = 0;
        this.lastLogicStatsUpdate = this.lastLogicTime;

        console.log(`[FrameRate] Starting hybrid loop - Logic: ${this.targetFPS || 'unlimited'} FPS, Render: ${this.monitorRefreshRate}Hz`);

        // Start the logic update loop (setTimeout-based for high FPS)
        this._scheduleLogicUpdate();

        // Start the render loop (requestAnimationFrame-based)
        this._scheduleRender();
    }

    /**
     * Stop the hybrid game loop
     */
    stopHybridLoop() {
        this.isRunning = false;
        this.logicPaused = false;
        this.displaySynced = false;
        this._logicDriver = null;
        this._renderDriver = null;

        if (this.logicTimeoutId !== null) {
            clearTimeout(this.logicTimeoutId);
            this.logicTimeoutId = null;
        }

        if (this.renderAnimationId !== null) {
            cancelAnimationFrame(this.renderAnimationId);
            this.renderAnimationId = null;
        }

        this.updateCallback = null;
        this.renderCallback = null;
        console.log('[FrameRate] Hybrid loop stopped');
    }

    /**
     * Pause the hybrid loop (keeps callbacks, just stops scheduling)
     */
    pauseHybridLoop() {
        if (!this.isRunning) return;
        this.logicPaused = true;
        this._logicDriver = null;
        if (this.logicTimeoutId !== null) {
            clearTimeout(this.logicTimeoutId);
            this.logicTimeoutId = null;
        }
        // Keep render loop running for paused screen display
    }

    /**
     * Resume the hybrid loop after pause
     */
    resumeHybridLoop() {
        if (!this.isRunning || !this.updateCallback || !this.logicPaused) return;

        this.logicPaused = false;
        this.lastLogicTime = performance.now();
        this.accumulator = 0;
        if (this.logicTimeoutId === null) {
            this._scheduleLogicUpdate();
        }
    }

    /**
     * Schedule the next logic update
     * @private
     */
    _scheduleLogicUpdate() {
        // A callback can pause and resume, or restart the whole loop, before
        // returning. Its replacement already scheduled the next update.
        if (!this.isRunning || this.logicPaused || this.displaySynced || this.logicTimeoutId !== null) return;

        if (!this._logicDriver) {
            const tick = () => {
                if (this._logicDriver === tick) this._logicTick();
            };
            this._logicDriver = tick;
        }

        const now = performance.now();
        const targetInterval = this.targetFPS > 0 ? 1000 / this.targetFPS : 1; // 1ms for unlimited

        // Calculate time until next update
        const elapsed = now - this.lastLogicTime;
        const delay = Math.max(0, targetInterval - elapsed);

        this.logicTimeoutId = setTimeout(this._logicDriver, delay);
    }

    /**
     * Logic update tick
     * @private
     */
    _logicTick() {
        // The timeout that entered this callback is no longer an outstanding
        // owner. Clearing the handle lets a real resume schedule exactly one
        // replacement, while logicPaused prevents a pause raised from inside
        // updateCallback from being undone by the tail schedule below.
        this.logicTimeoutId = null;
        if (!this.isRunning || this.logicPaused) return;

        const now = performance.now();
        const delta = now - this.lastLogicTime;
        this.lastLogicTime = now;

        // Track logic updates per second
        this.logicUpdateCount++;
        const statsDelta = now - this.lastLogicStatsUpdate;
        if (statsDelta >= 1000) {
            this.logicUpdatesPerSecond = Math.round((this.logicUpdateCount * 1000) / statsDelta);
            this.logicUpdateCount = 0;
            this.lastLogicStatsUpdate = now;
        }

        // Call the update function with delta time
        if (this.updateCallback) {
            try {
                this.updateCallback(now, delta);
            } catch (error) {
                console.error('[FrameRate] Error in update callback:', error);
            }
        }

        // Schedule next logic update
        this._scheduleLogicUpdate();
    }

    /**
     * Schedule the next render frame
     * @private
     */
    _scheduleRender() {
        if (!this.isRunning) return;

        if (!this._renderDriver) {
            const draw = (timestamp) => {
                if (this._renderDriver === draw) this._renderTick(timestamp);
            };
            this._renderDriver = draw;
        }
        this.renderAnimationId = requestAnimationFrame(this._renderDriver);
    }

    /**
     * Render tick
     * @private
     */
    _renderTick(timestamp) {
        if (!this.isRunning) return;
        const driver = this._renderDriver;

        // Record frame for FPS stats
        this.recordFrame(timestamp);

        if (this.displaySynced && !this.logicPaused && this.updateCallback) {
            // The rAF timestamp can precede the clock reading the loop started from.
            const delta = Math.max(0, timestamp - this.lastLogicTime);
            this.lastLogicTime = Math.max(this.lastLogicTime, timestamp);
            this.logicUpdateCount++;
            try {
                this.updateCallback(timestamp, delta);
            } catch (error) {
                console.error('[FrameRate] Error in update callback:', error);
            }
            // A replacement session owns its first draw and timestamp.
            if (this._renderDriver !== driver) return;
        }

        // Calculate interpolation alpha for smooth rendering between logic frames
        const targetInterval = this.targetFPS > 0 ? 1000 / this.targetFPS : 16.67;
        const timeSinceLastLogic = timestamp - this.lastLogicTime;
        const alpha = Math.min(1, timeSinceLastLogic / targetInterval);

        // Call render with interpolation alpha
        if (this.renderCallback) {
            try {
                this.renderCallback(timestamp, alpha);
            } catch (error) {
                console.error('[FrameRate] Error in render callback:', error);
            }
        }

        if (this._renderDriver === driver) this._scheduleRender();
    }

    /**
     * Get interpolation alpha for smooth rendering between logic frames
     * @returns {number} Value between 0 and 1
     */
    getInterpolationAlpha() {
        if (this.targetFPS <= 0) return 1;

        const now = performance.now();
        const targetInterval = 1000 / this.targetFPS;
        const timeSinceLastLogic = now - this.lastLogicTime;
        return Math.min(1, timeSinceLastLogic / targetInterval);
    }
}
