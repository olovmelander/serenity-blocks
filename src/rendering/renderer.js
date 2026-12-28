// =================================================================================
// RENDERER.JS - WebGL Rendering Engine for Serenity Blocks
// =================================================================================

import { getQualityConfig, normalizeQuality } from '../utils/quality.js';
import { throttle } from '../utils/performance-utils.js';
import { TextureManager, BufferManager } from '../utils/texture-manager.js';
import { gpuResilience } from '../utils/gpu-context-resilience.js';
import { eventBus, EVENTS } from '../events/event-bus.js';
import { getGlobalRenderScale } from '../themes/base-theme.js';

// Cached default color to avoid per-frame array allocation in renderFrame()
const DEFAULT_PARTICLE_COLOR = new Float32Array([1.0, 1.0, 1.0]);

const TEXTURE_VERTEX_SHADER = `
    attribute vec2 a_position;
    attribute vec2 a_texcoord;

    uniform float u_zIndex;
    varying vec2 v_texcoord;

    void main() {
       gl_Position = vec4(a_position, u_zIndex, 1.0);
       v_texcoord = a_texcoord;
    }
`;

const TEXTURE_FRAGMENT_SHADER = `
    precision mediump float;

    varying vec2 v_texcoord;
    uniform sampler2D u_texture;

    void main() {
       gl_FragColor = texture2D(u_texture, v_texcoord);
    }
`;

class TexturedQuad {
    constructor(gl, sourceCanvas, zIndex) {
        this.gl = gl;
        this.source = sourceCanvas;
        this.zIndex = zIndex;
        this.restoreTexture();
        this._dirty = true;
    }

    restoreTexture() {
        const { gl, source } = this;
        const texture = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, texture);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);

        // Explicitly set pixel store parameters to avoid deprecation warnings
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);

        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
        this.texture = texture;
        this.sourceWidth = source.width;
        this.sourceHeight = source.height;
    }

    draw() {
        const { gl } = this;
        this.updateTexture();
        gl.bindTexture(gl.TEXTURE_2D, this.texture);
        gl.drawArrays(gl.TRIANGLES, 0, 6);
    }

    /**
     * Mark the texture as needing re-upload on next draw.
     * Source canvases should call this after drawing new content.
     */
    markDirty() {
        this._dirty = true;
    }

    updateTexture() {
        const { gl } = this;
        if (!this.source) {
            return;
        }

        // Skip GPU upload if source hasn't changed (dirty-flag optimization)
        // Sources that use markDirty() skip unnecessary texSubImage2D calls.
        // Sources without dirty tracking (legacy) always upload (dirty defaults to true).
        if (!this._dirty) {
            return;
        }
        this._dirty = false;

        gl.bindTexture(gl.TEXTURE_2D, this.texture);

        // If the source canvas resized, reallocate the texture; otherwise just upload new pixels
        if (this.sourceWidth !== this.source.width || this.sourceHeight !== this.source.height) {
            this.sourceWidth = this.source.width;
            this.sourceHeight = this.source.height;
            gl.texImage2D(
                gl.TEXTURE_2D,
                0,
                gl.RGBA,
                gl.RGBA,
                gl.UNSIGNED_BYTE,
                this.source,
            );
        } else {
            gl.texSubImage2D(
                gl.TEXTURE_2D,
                0,
                0,
                0,
                gl.RGBA,
                gl.UNSIGNED_BYTE,
                this.source,
            );
        }
    }
}

const PARTICLE_VERTEX_SHADER = `
    attribute vec2 a_position;
    attribute float a_size;
    attribute float a_alpha;

    varying float v_alpha;

    uniform vec2 u_resolution;
    uniform float u_zIndex;

    void main() {
        vec2 zeroToOne = a_position / u_resolution;
        vec2 zeroToTwo = zeroToOne * 2.0;
        vec2 clipSpace = zeroToTwo - 1.0;

        gl_Position = vec4(clipSpace * vec2(1, -1), u_zIndex, 1);
        gl_PointSize = a_size;
        v_alpha = a_alpha;
    }
`;

const PARTICLE_FRAGMENT_SHADER = `
    precision mediump float;

    varying float v_alpha;
    uniform vec3 u_color;

    void main() {
        float dist = distance(gl_PointCoord, vec2(0.5, 0.5));
        if (dist > 0.5) {
            discard;
        }
        // Softer, wider glow with a slightly brighter core
        float glow = pow(1.0 - dist * 2.0, 1.5) * 0.8 + 0.2;
        gl_FragColor = vec4(u_color, v_alpha * glow);
    }
`;

class ParticleSystem {
    constructor(gl, numParticles, themeConfig) {
        this.gl = gl;
        this.numParticles = numParticles;
        this.themeConfig = themeConfig;
        this.zIndex = themeConfig.zIndex || 0.0;
        this.behavior = themeConfig.behavior || 'standard';
        this.islandTargets = this.themeConfig.islandData || null;

        this.positions = new Float32Array(numParticles * 2);
        this.velocities = new Float32Array(numParticles * 2);
        this.sizes = new Float32Array(numParticles);
        this.alphas = new Float32Array(numParticles);
        this.lifetimes = new Float32Array(numParticles);

        if (this.islandTargets) {
            this.particleIslandMap = new Int32Array(numParticles);
        }

        if (this.behavior === 'firefly') {
            this.wanderAngles = new Float32Array(numParticles);
            // 0: state (0:fade-in, 1:glow, 2:fade-out, 3:dark), 1: timer, 2: fadeInTime, 3: glowTime, 4: fadeOutTime, 5: darkTime
            this.blinkInfo = new Float32Array(numParticles * 6);
            this.fireflyStates = new Uint8Array(numParticles); // 0: wandering, 1: targeting, 2: clustering
            this.clusterTargets = new Float32Array(numParticles * 2);
            this.clusterTimers = new Float32Array(numParticles);
            this.dartInfo = new Float32Array(numParticles * 2); // 0: isDarting, 1: dartTimer
            this.clusterPoints = Array.from({ length: 5 }, () => ({
                x: Math.random() * this.gl.canvas.width,
                y: Math.random() * this.gl.canvas.height * 0.6 + this.gl.canvas.height * 0.35, // Mid-to-lower section
            }));
        } else if (this.behavior === 'petal') {
            this.rotations = new Float32Array(numParticles);
            this.rotationSpeeds = new Float32Array(numParticles);
            this.swayFactors = new Float32Array(numParticles * 2); // For more complex sway
            this.wind = { x: 0.1, y: 0 };
            this.lastWindGust = 0;
            this.nextWindGustTime = Math.random() * 4000 + 8000; // 8-12 seconds
            this.windGustTimeoutId = null;
        } else if (this.behavior === 'spiraling-debris') {
            this.angles = new Float32Array(numParticles);
            this.radii = new Float32Array(numParticles * 3); // x-radius, y-radius, z-radius (for perspective)
            this.centers = new Float32Array(numParticles * 2);
            this.speeds = new Float32Array(numParticles);
        } else if (this.behavior === 'horizontal-drift') {
            this.driftFactors = new Float32Array(numParticles);
        } else if (this.behavior === 'crystal-growth') {
            this.growthInfo = new Float32Array(numParticles * 2); // currentSize, growthRate
        } else if (this.behavior === 'incense-smoke') {
            this.spiralInfo = new Float32Array(numParticles * 3); // angle, radius, speed
        }

        this.restoreBuffers();

        for (let i = 0; i < numParticles; i++) {
            this.spawnParticle(i);
        }
    }

    restoreBuffers() {
        const { gl } = this;
        this.positionBuffer = gl.createBuffer();
        this.sizeBuffer = gl.createBuffer();
        this.alphaBuffer = gl.createBuffer();
        // A new context needs every buffer even if the next tick skips physics.
        this.attribLocations = null;
        this.positionBufferDirty = true;
        this.sizeBufferDirty = true;
        this.alphaBufferDirty = true;
    }

    spawnParticle(i) {
        const { width, height } = this.gl.canvas;
        const config = this.themeConfig;

        if (this.islandTargets) {
            this.particleIslandMap[i] = Math.floor(Math.random() * this.islandTargets.length);
        }

        this.positions[i * 2] = Math.random() * width;
        this.positions[i * 2 + 1] = Math.random() * height;

        this.sizes[i] = Math.random() * (config.maxSize - config.minSize) + config.minSize;
        this.lifetimes[i] = config.lifetime === Infinity ? Infinity : Math.random() * config.lifetime;

        this.positionBufferDirty = true;
        this.sizeBufferDirty = true;
        this.alphaBufferDirty = true;

        if (this.behavior === 'firefly') {
            this.positions[i * 2 + 1] = Math.random() * height * 0.9 + height * 0.1; // Spawn away from very top/bottom
            this.velocities[i * 2] = 0;
            this.velocities[i * 2 + 1] = 0;
            this.wanderAngles[i] = Math.random() * Math.PI * 2;

            // Blinking state machine setup
            const blinkOffset = i * 6;
            this.blinkInfo[blinkOffset] = Math.floor(Math.random() * 4); // Start in a random state
            this.blinkInfo[blinkOffset + 2] = Math.random() * 200 + 300; // Fade-in: 0.3-0.5s
            this.blinkInfo[blinkOffset + 3] = Math.random() * 500 + 500; // Glow: 0.5-1.0s
            this.blinkInfo[blinkOffset + 4] = Math.random() * 300 + 500; // Fade-out: 0.5-0.8s
            this.blinkInfo[blinkOffset + 5] = Math.random() * 2000 + 1000; // Dark: 1-3s
            this.blinkInfo[blinkOffset + 1] = this.blinkInfo[blinkOffset + 2 + this.blinkInfo[blinkOffset]]; // Set initial timer
            this.alphas[i] = 0; // Start dark

            this.fireflyStates[i] = 0; // Start in wandering state
            this.clusterTimers[i] = 0;
            this.dartInfo[i * 2] = 0; // Not darting
            this.dartInfo[i * 2 + 1] = 0; // Dart timer
        } else if (this.behavior === 'petal') {
            this.positions[i * 2] = Math.random() * (width + 200) - 100; // Start further off-screen
            this.positions[i * 2 + 1] = -Math.random() * 50 - 10; // Start just above the screen
            this.velocities[i * 2] = (Math.random() - 0.5) * 0.3; // Base horizontal drift
            this.velocities[i * 2 + 1] = (Math.random() * 0.3 + 0.7) * config.speed; // Vertical speed with less variation
            this.rotations[i] = Math.random() * 360;
            this.rotationSpeeds[i] = (Math.random() - 0.5) * 3;
            this.alphas[i] = Math.random() * (config.maxAlpha - config.minAlpha) + config.minAlpha;
            this.swayFactors[i * 2] = Math.random() * 2 + 1; // Sway frequency
            this.swayFactors[i * 2 + 1] = Math.random() * 0.5 + 0.5; // Sway amplitude
        } else if (this.behavior === 'upward-waterfall') {
            let spawnX;
            let spawnY;
            if (this.islandTargets && this.islandTargets.length > 0) {
                const island = this.islandTargets[this.particleIslandMap[i]];
                const rect = island.raw.getBoundingClientRect();
                spawnX = rect.left + Math.random() * rect.width;
                spawnY = rect.top + rect.height;
            } else {
                spawnX = Math.random() * width;
                spawnY = height + Math.random() * height * 0.5;
            }
            this.positions[i * 2] = spawnX;
            this.positions[i * 2 + 1] = spawnY;
            this.velocities[i * 2] = (Math.random() - 0.5) * config.speed * 0.2;
            this.velocities[i * 2 + 1] = -(Math.random() * 0.4 + 0.8) * config.speed; // Fast upwards
            this.alphas[i] = Math.random() * (config.maxAlpha - config.minAlpha) + config.minAlpha;
            this.lifetimes[i] = Math.random() * config.lifetime;
        } else if (this.behavior === 'spiraling-debris') {
            if (this.islandTargets && this.islandTargets.length > 0) {
                const island = this.islandTargets[this.particleIslandMap[i]];
                const rect = island.raw.getBoundingClientRect();
                this.centers[i * 2] = rect.left + rect.width / 2;
                this.centers[i * 2 + 1] = rect.top + rect.height / 2;
            } else {
                const presetCenters = config.centerPoints;
                if (presetCenters && presetCenters.length > 0) {
                    const chosen = presetCenters[Math.floor(Math.random() * presetCenters.length)];
                    this.centers[i * 2] = chosen.x;
                    this.centers[i * 2 + 1] = chosen.y;
                } else {
                    this.centers[i * 2] = Math.random() * width;
                    this.centers[i * 2 + 1] = Math.random() * height;
                }
            }

            const [minRadiusX, maxRadiusX] = config.radiusXRange || [40, 120];
            const [minRadiusY, maxRadiusY] = config.radiusYRange || [20, 80];
            this.radii[i * 3] = Math.random() * (maxRadiusX - minRadiusX) + minRadiusX; // x-radius
            this.radii[i * 3 + 1] = Math.random() * (maxRadiusY - minRadiusY) + minRadiusY; // y-radius
            this.angles[i] = Math.random() * Math.PI * 2;
            const [minSpeed, maxSpeed] = config.speedRange || [0.005, 0.015];
            const direction = Math.random() < (config.clockwiseProbability ?? 0.5) ? 1 : -1;
            this.speeds[i] = (Math.random() * (maxSpeed - minSpeed) + minSpeed) * direction;
            this.alphas[i] = Math.random() * (config.maxAlpha - config.minAlpha) + config.minAlpha;
        } else if (this.behavior === 'horizontal-drift') {
            const fromLeft = Math.random() > 0.5;
            this.positions[i * 2] = fromLeft ? -Math.random() * 50 : width + Math.random() * 50;
            this.positions[i * 2 + 1] = Math.random() * height;
            this.velocities[i * 2] = (fromLeft ? 1 : -1) * (Math.random() * 0.5 + 0.5) * config.speed;
            this.velocities[i * 2 + 1] = (Math.random() - 0.5) * 0.1; // Slow vertical drift
            this.alphas[i] = Math.random() * (config.maxAlpha - config.minAlpha) + config.minAlpha;
            this.driftFactors[i] = Math.random() * 2 - 1; // -1 to 1
        } else if (this.behavior === 'crystal-growth') {
            this.positions[i * 2] = Math.random() * width;
            this.positions[i * 2 + 1] = Math.random() * height;
            this.growthInfo[i * 2] = 0; // currentSize
            this.growthInfo[i * 2 + 1] = (Math.random() * 0.02 + 0.01) * config.speed; // growthRate
            this.lifetimes[i] = config.lifetime;
            this.alphas[i] = 0;
            this.sizes[i] = config.maxSize; // The shader uses a_size for gl_PointSize
        } else if (this.behavior === 'incense-smoke') {
            this.positions[i * 2] = width / 2 + (Math.random() - 0.5) * 100;
            this.positions[i * 2 + 1] = height;
            this.velocities[i * 2] = 0;
            this.velocities[i * 2 + 1] = -(Math.random() * 0.3 + 0.2) * config.speed;
            this.spiralInfo[i * 3] = Math.random() * Math.PI * 2; // angle
            this.spiralInfo[i * 3 + 1] = Math.random() * 10 + 5; // initial radius
            this.spiralInfo[i * 3 + 2] = (Math.random() - 0.5) * 0.04; // spiral speed
            this.lifetimes[i] = config.lifetime;
            this.alphas[i] = 0;
        } else if (this.behavior === 'waterfall') {
            // Spawn in multiple streams
            const streamIndex = i % 7; // 7 waterfalls
            const streamX = (0.1 + streamIndex * 0.13 + Math.random() * 0.05) * width;
            this.positions[i * 2] = streamX;
            this.positions[i * 2 + 1] = Math.random() * -height; // Start well above screen
            this.velocities[i * 2] = (Math.random() - 0.5) * config.speed * 0.1; // Little horizontal sway
            this.velocities[i * 2 + 1] = (Math.random() * 0.2 + 0.8) * config.speed; // Fast downwards
            this.alphas[i] = Math.random() * (config.maxAlpha - config.minAlpha) + config.minAlpha;
            this.lifetimes[i] = Math.random() * config.lifetime;
        } else {
            // 'standard' or 'ambient'
            this.velocities[i * 2] = (Math.random() - 0.5) * config.speed;
            this.velocities[i * 2 + 1] = (Math.random() - 0.5) * config.speed;
            this.alphas[i] = Math.random() * (config.maxAlpha - config.minAlpha) + config.minAlpha;
        }
    }

    update() {
        const { width, height } = this.gl.canvas;
        const config = this.themeConfig;
        this.positionBufferDirty = true;
        // Other behaviors only assign opacity at spawn.
        if (this.behavior === 'firefly' || this.behavior === 'spiraling-debris'
            || this.behavior === 'crystal-growth' || this.behavior === 'incense-smoke') {
            this.alphaBufferDirty = true;
        }

        // Hoist: read each island's bounding rect ONCE per update (per frame) instead of
        // once per particle. Values are refreshed every frame, so layout tracking is preserved.
        if (this.behavior === 'spiraling-debris' && this.islandTargets && this.islandTargets.length > 0) {
            this._islandCenters = this._islandCenters || new Float32Array(this.islandTargets.length * 2);
            for (let k = 0; k < this.islandTargets.length; k++) {
                const rect = this.islandTargets[k].raw.getBoundingClientRect();
                this._islandCenters[k * 2] = rect.left + rect.width / 2;
                this._islandCenters[k * 2 + 1] = rect.top + rect.height / 2;
            }
        }

        for (let i = 0; i < this.numParticles; i++) {
            if (this.lifetimes[i] !== Infinity) {
                this.lifetimes[i]--;
                if (this.lifetimes[i] <= 0) {
                    this.spawnParticle(i);
                    continue;
                }
            }

            if (this.behavior === 'firefly') {
                const state = this.fireflyStates[i];
                const dartOffset = i * 2;
                const isDarting = this.dartInfo[dartOffset] === 1;

                // Movement Logic
                if (isDarting) {
                    this.dartInfo[dartOffset + 1]--; // Decrement dart timer
                    if (this.dartInfo[dartOffset + 1] <= 0) {
                        this.dartInfo[dartOffset] = 0; // End dart
                    }
                } else {
                    // Wandering behavior
                    this.wanderAngles[i] += (Math.random() - 0.5) * 0.3; // More gentle turns
                    const baseSpeed = 0.05;
                    this.velocities[i * 2] += Math.cos(this.wanderAngles[i]) * baseSpeed;
                    this.velocities[i * 2 + 1] += Math.sin(this.wanderAngles[i]) * baseSpeed;

                    // Occasional darting
                    if (Math.random() < 0.005) {
                        this.dartInfo[dartOffset] = 1; // Start darting
                        this.dartInfo[dartOffset + 1] = Math.random() * 30 + 20; // Dart for 20-50 frames
                        const dartAngle = this.wanderAngles[i] + (Math.random() - 0.5) * 0.5;
                        const dartSpeed = Math.random() * 1.5 + 1.0;
                        this.velocities[i * 2] = Math.cos(dartAngle) * dartSpeed;
                        this.velocities[i * 2 + 1] = Math.sin(dartAngle) * dartSpeed;
                    }
                }

                // Apply friction/drag
                this.velocities[i * 2] *= 0.97;
                this.velocities[i * 2 + 1] *= 0.97;

                this.positions[i * 2] += this.velocities[i * 2];
                this.positions[i * 2 + 1] += this.velocities[i * 2 + 1];

                // Screen boundary collision
                if (this.positions[i * 2] < 0) {
                    this.positions[i * 2] = 0;
                    this.velocities[i * 2] *= -0.8;
                }
                if (this.positions[i * 2] > width) {
                    this.positions[i * 2] = width;
                    this.velocities[i * 2] *= -0.8;
                }
                if (this.positions[i * 2 + 1] < 0) {
                    this.positions[i * 2 + 1] = 0;
                    this.velocities[i * 2 + 1] *= -0.8;
                }
                if (this.positions[i * 2 + 1] > height) {
                    this.positions[i * 2 + 1] = height;
                    this.velocities[i * 2 + 1] *= -0.8;
                }

                // Blinking State Machine
                const blinkOffset = i * 6;
                let blinkState = this.blinkInfo[blinkOffset];
                let timer = this.blinkInfo[blinkOffset + 1];
                const fadeInTime = this.blinkInfo[blinkOffset + 2];
                const glowTime = this.blinkInfo[blinkOffset + 3];
                const fadeOutTime = this.blinkInfo[blinkOffset + 4];
                const darkTime = this.blinkInfo[blinkOffset + 5];
                const maxAlpha = config.maxAlpha || 1.0;

                timer -= 16.67; // Approximate ms per frame
                if (timer <= 0) {
                    blinkState = (blinkState + 1) % 4;
                    this.blinkInfo[blinkOffset] = blinkState;
                    const durations = [fadeInTime, glowTime, fadeOutTime, darkTime];
                    timer = durations[blinkState];
                }
                this.blinkInfo[blinkOffset + 1] = timer;

                switch (blinkState) {
                case 0: // FADE_IN
                    this.alphas[i] = maxAlpha * (1.0 - timer / fadeInTime);
                    break;
                case 1: // GLOW
                    this.alphas[i] = maxAlpha;
                    break;
                case 2: // FADE_OUT
                    this.alphas[i] = maxAlpha * (timer / fadeOutTime);
                    break;
                case 3: // DARK
                    this.alphas[i] = 0;
                    break;
                }
            } else if (this.behavior === 'ambient') {
                this.positions[i * 2] += this.velocities[i * 2];
                this.positions[i * 2 + 1] += this.velocities[i * 2 + 1];

                if (this.positions[i * 2] < 0 || this.positions[i * 2] > width) this.velocities[i * 2] *= -1;
                if (this.positions[i * 2 + 1] < 0 || this.positions[i * 2 + 1] > height) this.velocities[i * 2 + 1] *= -1;
            } else if (this.behavior === 'petal') {
                // Wind Gust Logic
                const now = Date.now();
                if (now - this.lastWindGust > this.nextWindGustTime) {
                    this.wind.x = Math.random() * 0.5 + 0.5; // Stronger gust
                    this.windGustTimeoutId = setTimeout(
                        () => {
                            this.wind.x = 0.1;
                        },
                        Math.random() * 800 + 500,
                    ); // Gust duration
                    this.lastWindGust = now;
                    this.nextWindGustTime = Math.random() * 4000 + 8000;
                }

                // Apply base velocity and wind
                this.positions[i * 2] += this.velocities[i * 2] + this.wind.x;
                this.positions[i * 2 + 1] += this.velocities[i * 2 + 1];
                this.rotations[i] += this.rotationSpeeds[i];

                // More complex sway using swayFactors
                const swayFrequency = this.swayFactors[i * 2];
                const swayAmplitude = this.swayFactors[i * 2 + 1];
                this.positions[i * 2]
                    += Math.sin(this.positions[i * 2 + 1] / (50 / swayFrequency)) * swayAmplitude;

                // Reset when it goes off screen (bottom or sides)
                if (
                    this.positions[i * 2 + 1] > height + 20
                    || this.positions[i * 2] > width + 20
                    || this.positions[i * 2] < -20
                ) {
                    this.spawnParticle(i);
                }
            } else if (this.behavior === 'upward-waterfall') {
                this.positions[i * 2] += this.velocities[i * 2];
                this.positions[i * 2 + 1] += this.velocities[i * 2 + 1];
                if (this.positions[i * 2 + 1] < -20) {
                    // Reset when it goes off top
                    this.spawnParticle(i);
                }
            } else if (this.behavior === 'spiraling-debris') {
                if (this.islandTargets && this.islandTargets.length > 0) {
                    const islandIdx = this.particleIslandMap[i];
                    this.centers[i * 2] = this._islandCenters[islandIdx * 2];
                    this.centers[i * 2 + 1] = this._islandCenters[islandIdx * 2 + 1];
                }
                this.angles[i] += this.speeds[i];
                const centerX = this.centers[i * 2];
                const centerY = this.centers[i * 2 + 1];
                const radiusX = this.radii[i * 3];
                const radiusY = this.radii[i * 3 + 1];
                this.positions[i * 2] = centerX + Math.cos(this.angles[i]) * radiusX;
                this.positions[i * 2 + 1] = centerY + Math.sin(this.angles[i]) * radiusY;
                // Fade in and out
                this.alphas[i] = Math.sin(this.angles[i] * 0.5) * 0.5 + 0.5;
            } else if (this.behavior === 'horizontal-drift') {
                this.positions[i * 2] += this.velocities[i * 2];
                this.positions[i * 2 + 1] += this.velocities[i * 2 + 1];
                this.positions[i * 2 + 1]
                    += Math.sin(this.positions[i * 2] / 100) * this.driftFactors[i] * 0.2;

                if (
                    (this.velocities[i * 2] > 0 && this.positions[i * 2] > width + 20)
                    || (this.velocities[i * 2] < 0 && this.positions[i * 2] < -20)
                ) {
                    this.spawnParticle(i);
                }
            } else if (this.behavior === 'crystal-growth') {
                const { lifetime } = this.themeConfig;
                const progress = (lifetime - this.lifetimes[i]) / lifetime;

                // Grow then shrink
                this.growthInfo[i * 2] += this.growthInfo[i * 2 + 1];
                this.sizes[i] = Math.min(this.themeConfig.maxSize, this.growthInfo[i * 2]);
                this.sizeBufferDirty = true; // Size is dynamically changing

                // Fade in then fade out
                if (progress < 0.5) {
                    this.alphas[i] = progress * 2 * this.themeConfig.maxAlpha;
                } else {
                    this.alphas[i] = (1 - progress) * 2 * this.themeConfig.maxAlpha;
                }

                if (this.lifetimes[i] <= 0) {
                    this.spawnParticle(i);
                }
            } else if (this.behavior === 'incense-smoke') {
                const { lifetime } = this.themeConfig;
                const progress = (lifetime - this.lifetimes[i]) / lifetime;

                // Update spiral
                this.spiralInfo[i * 3] += this.spiralInfo[i * 3 + 2]; // angle
                this.spiralInfo[i * 3 + 1] += 0.1; // radius increases

                const spiralX = Math.cos(this.spiralInfo[i * 3]) * this.spiralInfo[i * 3 + 1];
                this.positions[i * 2] += spiralX;
                this.positions[i * 2 + 1] += this.velocities[i * 2 + 1];

                // Fade in and out
                if (progress < 0.2) {
                    this.alphas[i] = (progress / 0.2) * this.themeConfig.maxAlpha;
                } else {
                    this.alphas[i] = (1 - (progress - 0.2) / 0.8) * this.themeConfig.maxAlpha;
                }
                this.sizes[i] = this.themeConfig.minSize
                    + progress * (this.themeConfig.maxSize - this.themeConfig.minSize);
                this.sizeBufferDirty = true; // Size is dynamically changing

                if (this.lifetimes[i] <= 0) {
                    this.spawnParticle(i);
                }
            } else if (this.behavior === 'waterfall') {
                this.positions[i * 2] += this.velocities[i * 2];
                this.positions[i * 2 + 1] += this.velocities[i * 2 + 1];
                // Lifetime check at the top handles respawning
            } else {
                // standard behavior
                this.positions[i * 2] += this.velocities[i * 2];
                this.positions[i * 2 + 1] += this.velocities[i * 2 + 1];

                if (
                    this.positions[i * 2] < 0
                    || this.positions[i * 2] > width
                    || this.positions[i * 2 + 1] < 0
                    || this.positions[i * 2 + 1] > height
                ) {
                    this.spawnParticle(i);
                }
            }
        }
    }

    bindBuffers(program) {
        const { gl } = this;

        // A linked program owns the same locations for every particle system.
        program.attribLocations ??= {
            position: gl.getAttribLocation(program, 'a_position'),
            size: gl.getAttribLocation(program, 'a_size'),
            alpha: gl.getAttribLocation(program, 'a_alpha'),
        };
        this.attribLocations = program.attribLocations;

        // Keep drawing on ticks between physics updates without copying unchanged arrays.
        gl.bindBuffer(gl.ARRAY_BUFFER, this.positionBuffer);
        if (this.positionBufferDirty) {
            gl.bufferData(gl.ARRAY_BUFFER, this.positions, gl.DYNAMIC_DRAW);
            this.positionBufferDirty = false;
        }
        gl.enableVertexAttribArray(this.attribLocations.position);
        gl.vertexAttribPointer(this.attribLocations.position, 2, gl.FLOAT, false, 0, 0);

        // Size buffer - ONLY upload when dirty (optimization)
        // Most particle behaviors have static sizes after spawn, so we avoid
        // unnecessary GPU uploads by only updating when sizes actually change
        gl.bindBuffer(gl.ARRAY_BUFFER, this.sizeBuffer);
        if (this.sizeBufferDirty) {
            gl.bufferData(gl.ARRAY_BUFFER, this.sizes, gl.DYNAMIC_DRAW);
            this.sizeBufferDirty = false; // Clear dirty flag
        }
        gl.enableVertexAttribArray(this.attribLocations.size);
        gl.vertexAttribPointer(this.attribLocations.size, 1, gl.FLOAT, false, 0, 0);

        gl.bindBuffer(gl.ARRAY_BUFFER, this.alphaBuffer);
        if (this.alphaBufferDirty) {
            gl.bufferData(gl.ARRAY_BUFFER, this.alphas, gl.DYNAMIC_DRAW);
            this.alphaBufferDirty = false;
        }
        gl.enableVertexAttribArray(this.attribLocations.alpha);
        gl.vertexAttribPointer(this.attribLocations.alpha, 1, gl.FLOAT, false, 0, 0);
    }

    draw() {
        this.gl.drawArrays(this.gl.POINTS, 0, this.numParticles);

        // Disable vertex attributes after drawing to prevent WebGL errors
        if (this.attribLocations) {
            this.gl.disableVertexAttribArray(this.attribLocations.position);
            this.gl.disableVertexAttribArray(this.attribLocations.size);
            this.gl.disableVertexAttribArray(this.attribLocations.alpha);
        }
    }

    dispose() {
        // Clear any pending wind-gust timeout ('petal' behavior) so it can't fire
        // after this system has been torn down.
        if (this.windGustTimeoutId !== null && this.windGustTimeoutId !== undefined) {
            clearTimeout(this.windGustTimeoutId);
            this.windGustTimeoutId = null;
        }
    }
}

export class WebGLRenderer {
    constructor(canvas, { deferContext = false } = {}) {
        this.canvas = canvas;
        this.gl = null;
        this._disposed = false;
        this.restoresOwnThemeResources = true;
        this.texturedQuads = [];
        this.particleSystems = [];
        this.render = this.render.bind(this);
        this.renderFrameBound = this.renderFrame.bind(this);
        this.useExternalRenderLoop = false;
        this.effectQuality = 'High';
        this.qualityConfig = getQualityConfig(this.effectQuality);
        this._frameSkipCounter = 0;
        this._particleUpdateCounter = 0;
        this.lastFrameDrawCalls = 0;

        // Most themes draw on independent canvases. The application can
        // park this surface until the first layer or particle system.
        if (!deferContext) this._ensureContext();
    }

    _ensureContext() {
        if (this._disposed) return false;
        if (this.gl) return true;
        this.gl = this.canvas.getContext('webgl', {
            alpha: true,
            depth: true,
            antialias: true,
            premultipliedAlpha: false,
            powerPreference: 'high-performance',
        })
            || this.canvas.getContext('experimental-webgl', {
                alpha: true,
                depth: true,
                antialias: true,
                premultipliedAlpha: false,
                powerPreference: 'high-performance',
            });

        if (!this.gl) {
            throw new Error('Cannot create WebGL context for the background.');
        }

        try {
            this._initializeContextResources();
        } catch (error) {
            // A failed shader or buffer setup must be retryable.
            this._releaseResources();
            throw error;
        }
        this.reportActiveRenderer(this.gl);
        return true;
    }

    _initializeContextResources() {
        console.log('[WebGLRenderer] WebGL context created successfully');

        this._initializeProgramsAndState();

        this.resize();

        // Store resize handler for proper cleanup
        // Throttle resize to max once every 100ms to reduce CPU usage
        this.resizeHandler = throttle(this.resize.bind(this), 100);
        window.addEventListener('resize', this.resizeHandler);

        // Listen to global layout/scale changes (for performance downscaling)
        this._settingsUnsub = eventBus.on(EVENTS.SETTINGS_CHANGED, (e) => {
            if (e && e.type === 'renderScale') {
                this.resize();
            }
        });

        console.log('[WebGLRenderer] Resize handler throttled to 100ms');

        this._initializeResourceManagers();

        this._unmonitorContext = gpuResilience.monitorWebGL(this.canvas, {
            label: 'WebGLRenderer',
            onLost: () => {
                this._contextLost = true;
                // GL ignores deletes during loss. After restore the old
                // handles would be invalid in the new context.
                this.textureManager.cleanup();
                this.bufferManager.cleanup();
                this.sharedPositionBuffer = null;
                this.sharedTexcoordBuffer = null;
                this.textureProgram = null;
                this.particleProgram = null;
            },
            onRestored: () => {
                this._contextLost = false;
                this._rebuildAfterContextRestore();
            },
        });
        this._contextLost = false;

        this._initializeSharedBuffers();
    }

    async reportActiveRenderer(gl) {
        if (!gl || this._disposed) return;
        try {
            const info = this.getRendererInfo(gl);
            console.log('%c[GPU] Active Renderer:', 'color: #00ff00; font-weight: bold;', info.full);
            window.activeGPURenderer = info.full;
            await window.electronAPI?.reportActiveGPURenderer?.(info.full);
        } catch (error) {
            console.warn('[GPU] Failed to report active renderer:', error?.message || error);
        }
    }

    _initializeProgramsAndState() {
        this.gl.enable(this.gl.DEPTH_TEST);
        this.gl.enable(this.gl.BLEND);
        this.gl.blendFunc(this.gl.SRC_ALPHA, this.gl.ONE_MINUS_SRC_ALPHA);

        try {
            this.textureProgram = this.createProgram(TEXTURE_VERTEX_SHADER, TEXTURE_FRAGMENT_SHADER);
            this.particleProgram = this.createProgram(PARTICLE_VERTEX_SHADER, PARTICLE_FRAGMENT_SHADER);
            this.textureProgram.uniforms = {
                u_texture: this.gl.getUniformLocation(this.textureProgram, 'u_texture'),
                u_zIndex: this.gl.getUniformLocation(this.textureProgram, 'u_zIndex'),
            };
            this.particleProgram.uniforms = {
                u_resolution: this.gl.getUniformLocation(this.particleProgram, 'u_resolution'),
                u_zIndex: this.gl.getUniformLocation(this.particleProgram, 'u_zIndex'),
                u_color: this.gl.getUniformLocation(this.particleProgram, 'u_color'),
            };
        } catch (error) {
            this._disposePrograms();
            throw error;
        }
    }

    _disposePrograms() {
        if (!this.textureProgram && !this.particleProgram) return;
        this.gl.useProgram(null);
        if (this.textureProgram) this.gl.deleteProgram(this.textureProgram);
        if (this.particleProgram) this.gl.deleteProgram(this.particleProgram);
        this.textureProgram = null;
        this.particleProgram = null;
    }

    _initializeResourceManagers() {
        if (this.textureManager) {
            this.textureManager.cleanup();
        }
        if (this.bufferManager) {
            this.bufferManager.cleanup();
        }

        this.textureManager = new TextureManager(this.gl, { maxTextures: 20 });
        this.bufferManager = new BufferManager(this.gl);
        console.log('[WebGLRenderer] GPU resource managers initialized');
    }

    _initializeSharedBuffers() {
        if (this.sharedPositionBuffer) {
            this.gl.deleteBuffer(this.sharedPositionBuffer);
        }
        if (this.sharedTexcoordBuffer) {
            this.gl.deleteBuffer(this.sharedTexcoordBuffer);
        }

        this.sharedPositionBuffer = this.gl.createBuffer();
        this.gl.bindBuffer(this.gl.ARRAY_BUFFER, this.sharedPositionBuffer);
        const positions = [-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1];
        this.gl.bufferData(this.gl.ARRAY_BUFFER, new Float32Array(positions), this.gl.STATIC_DRAW);

        this.sharedTexcoordBuffer = this.gl.createBuffer();
        this.gl.bindBuffer(this.gl.ARRAY_BUFFER, this.sharedTexcoordBuffer);
        const texcoords = [0, 1, 1, 1, 0, 0, 0, 0, 1, 1, 1, 0];
        this.gl.bufferData(this.gl.ARRAY_BUFFER, new Float32Array(texcoords), this.gl.STATIC_DRAW);
    }

    _rebuildAfterContextRestore() {
        this._initializeProgramsAndState();
        this._initializeResourceManagers();
        this._initializeSharedBuffers();
        // Keep the current CPU state, z-order and the running or parked loop.
        this.texturedQuads.forEach((quad) => quad.restoreTexture());
        this.particleSystems.forEach((system) => system.restoreBuffers());
        this.resize();
        console.log('[WebGLRenderer] Rebuilt shared state after context restore');
    }

    clearThemeResources() {
        if (!this.gl) return;

        this.stop();

        this.texturedQuads.forEach((quad) => {
            if (quad.texture) {
                this.gl.deleteTexture(quad.texture);
            }
            if (quad.positionBuffer) {
                this.gl.deleteBuffer(quad.positionBuffer);
            }
            if (quad.texcoordBuffer) {
                this.gl.deleteBuffer(quad.texcoordBuffer);
            }
        });

        this.particleSystems.forEach((ps) => {
            ps.dispose();
            if (ps.positionBuffer) {
                this.gl.deleteBuffer(ps.positionBuffer);
            }
            if (ps.sizeBuffer) {
                this.gl.deleteBuffer(ps.sizeBuffer);
            }
            if (ps.alphaBuffer) {
                this.gl.deleteBuffer(ps.alphaBuffer);
            }
        });

        this.texturedQuads = [];
        this.particleSystems = [];
    }

    /**
     * Get debug info about the GPU renderer
     */
    getRendererInfo(gl = this.gl) {
        if (!gl) return { full: 'WebGL not initialized' };

        const debugInfo = gl.getExtension('WEBGL_debug_renderer_info');
        if (debugInfo) {
            const vendor = gl.getParameter(debugInfo.UNMASKED_VENDOR_WEBGL);
            const renderer = gl.getParameter(debugInfo.UNMASKED_RENDERER_WEBGL);
            return { vendor, renderer, full: `${vendor} - ${renderer}` };
        }
        return {
            vendor: 'Unknown',
            renderer: gl.getParameter(gl.RENDERER),
            full: gl.getParameter(gl.RENDERER),
        };
    }

    resize() {
        if (!this.gl) return;
        const scale = getGlobalRenderScale();

        if (this.resolutionMode === 'fixed' && this.targetResolution) {
            this.canvas.width = Math.floor(this.targetResolution.width * scale);
            this.canvas.height = Math.floor(this.targetResolution.height * scale);
        } else {
            this.canvas.width = Math.floor(window.innerWidth * scale);
            this.canvas.height = Math.floor(window.innerHeight * scale);
        }

        this.gl.viewport(0, 0, this.canvas.width, this.canvas.height);
        console.log(
            '[WebGLRenderer] Canvas resized to:',
            this.canvas.width,
            'x',
            this.canvas.height,
            this.resolutionMode === 'fixed' ? '(Fixed)' : '(Auto)',
        );
    }

    /**
     * Set internal rendering resolution
     * @param {number} width
     * @param {number} height
     * @param {string} mode - 'auto' | 'fixed'
     */
    setInternalResolution(width, height, mode = 'auto') {
        console.log(`[WebGLRenderer] Setting internal resolution: ${width}x${height} (${mode})`);
        this.targetResolution = { width, height };
        this.resolutionMode = mode;
        this.resize();
    }

    addLayer(sourceCanvas, zIndex) {
        if (!this._ensureContext()) return;
        const quad = new TexturedQuad(this.gl, sourceCanvas, zIndex);
        this.texturedQuads.push(quad);
        this.texturedQuads.sort((a, b) => a.zIndex - b.zIndex);
        // A theme that loaded with nothing to draw leaves the render loop parked
        // (SB-12); wake it now that there is content.
        if (!this.animationFrameId && !this.useExternalRenderLoop) {
            this.start();
        }
    }

    createProgram(vertexShaderSource, fragmentShaderSource) {
        const { gl } = this;
        const program = gl.createProgram();
        if (!program) throw new Error('Cannot create a background WebGL program.');
        const shaders = [];
        const compile = (type, source) => {
            const shader = gl.createShader(type);
            if (!shader) throw new Error('Cannot create a background WebGL shader.');
            gl.attachShader(program, shader);
            shaders.push(shader);
            gl.shaderSource(shader, source);
            gl.compileShader(shader);
        };
        let linked = false;
        try {
            // Link status covers both shaders. Querying compile status after
            // each one would serialize three waits on the graphics driver.
            compile(gl.VERTEX_SHADER, vertexShaderSource);
            compile(gl.FRAGMENT_SHADER, fragmentShaderSource);
            gl.linkProgram(program);
            linked = gl.getProgramParameter(program, gl.LINK_STATUS);
            if (!linked) {
                const logs = [gl.getProgramInfoLog(program), ...shaders.map((s) => gl.getShaderInfoLog(s))];
                throw new Error(`Cannot link the background shaders: ${logs.filter(Boolean).join('\n')}`);
            }
            return program;
        } finally {
            shaders.forEach((shader) => {
                gl.detachShader(program, shader);
                gl.deleteShader(shader);
            });
            if (!linked) gl.deleteProgram(program);
        }
    }

    start() {
        if (this.animationFrameId) {
            this.stop();
        }
        if (this.useExternalRenderLoop || !this._hasContent()) {
            return;
        }

        this.animationFrameId = requestAnimationFrame(this.renderFrameBound);
    }

    stop() {
        if (this.animationFrameId) {
            cancelAnimationFrame(this.animationFrameId);
            this.animationFrameId = null;
        }
        this.lastFrameDrawCalls = 0;
        if (typeof window !== 'undefined') {
            window.activeDrawCalls = 0;
        }
        if (!this.gl) return;
        // Clear the canvas when stopping
        this.gl.clearColor(0.0, 0.0, 0.0, 0.0);
        this.gl.clear(this.gl.COLOR_BUFFER_BIT | this.gl.DEPTH_BUFFER_BIT);
    }

    /**
     * Cleanup method - removes all event listeners and clears resources
     * Should be called when renderer is being destroyed
     */
    cleanup() {
        if (this._disposed) return;
        this._disposed = true;
        this._releaseResources();
    }

    _releaseResources() {
        console.log('[WebGLRenderer] Starting cleanup...');

        // Stop animation loop
        this.stop();

        this.clearThemeResources();

        // Remove window resize listener
        if (this.resizeHandler) {
            window.removeEventListener('resize', this.resizeHandler);
            this.resizeHandler.cancel();
            this.resizeHandler = null;
            console.log('[WebGLRenderer] Resize listener removed');
        }

        // Remove context loss monitoring
        if (this._unmonitorContext) {
            this._unmonitorContext();
            this._unmonitorContext = null;
        }

        if (this._settingsUnsub) {
            this._settingsUnsub();
            this._settingsUnsub = null;
        }

        // Use resource managers for cleanup (more efficient and tracked)
        console.log('[WebGLRenderer] Disposing all GPU resources via managers');

        if (this.textureManager) {
            this.textureManager.cleanup();
        }

        if (this.bufferManager) {
            this.bufferManager.cleanup();
        }

        if (this.sharedPositionBuffer) {
            this.gl.deleteBuffer(this.sharedPositionBuffer);
            this.sharedPositionBuffer = null;
        }

        if (this.sharedTexcoordBuffer) {
            this.gl.deleteBuffer(this.sharedTexcoordBuffer);
            this.sharedTexcoordBuffer = null;
        }

        // Null out managers
        this.textureManager = null;
        this.bufferManager = null;
        this._disposePrograms();
        this.gl = null;

        console.log('✅ [WebGLRenderer] Cleanup complete - GPU resources freed');
    }

    _hasContent() {
        return this.texturedQuads.length > 0 || this.particleSystems.length > 0;
    }

    _drawTexturedQuads() {
        const { gl, textureProgram } = this;
        gl.useProgram(textureProgram);
        gl.uniform1i(textureProgram.uniforms.u_texture, 0);

        textureProgram.attribLocations ??= {
            posAttrib: gl.getAttribLocation(textureProgram, 'a_position'),
            texAttrib: gl.getAttribLocation(textureProgram, 'a_texcoord'),
        };
        const { posAttrib, texAttrib } = textureProgram.attribLocations;

        gl.bindBuffer(gl.ARRAY_BUFFER, this.sharedPositionBuffer);
        if (posAttrib >= 0) {
            gl.enableVertexAttribArray(posAttrib);
            gl.vertexAttribPointer(posAttrib, 2, gl.FLOAT, false, 0, 0);
        }

        gl.bindBuffer(gl.ARRAY_BUFFER, this.sharedTexcoordBuffer);
        if (texAttrib >= 0) {
            gl.enableVertexAttribArray(texAttrib);
            gl.vertexAttribPointer(texAttrib, 2, gl.FLOAT, false, 0, 0);
        }

        for (let i = 0; i < this.texturedQuads.length; i++) {
            const quad = this.texturedQuads[i];
            gl.activeTexture(gl.TEXTURE0);

            // Push zIndex separately instead of duplicating geometry
            gl.uniform1f(textureProgram.uniforms.u_zIndex, quad.zIndex);

            quad.draw();
        }

        if (posAttrib >= 0) gl.disableVertexAttribArray(posAttrib);
        if (texAttrib >= 0) gl.disableVertexAttribArray(texAttrib);
    }

    renderFrame() {
        // Phaser still calls us while the active theme draws on its own
        // canvas. Removing the last layer clears this surface in stop().
        if (!this._hasContent()) return;
        const { gl } = this;
        let currentFrameDrawCalls = 0;

        // Skip rendering if WebGL context is lost
        if (this._contextLost) {
            this.lastFrameDrawCalls = 0;
            if (typeof window !== 'undefined') window.activeDrawCalls = 0;
            if (!this.useExternalRenderLoop) {
                this.animationFrameId = requestAnimationFrame(this.renderFrameBound);
            }
            return;
        }

        if (this.qualityConfig?.renderFrameSkip > 0) {
            this._frameSkipCounter = (this._frameSkipCounter + 1) % (this.qualityConfig.renderFrameSkip + 1);
            if (this._frameSkipCounter !== 0) {
                this.lastFrameDrawCalls = 0;
                if (typeof window !== 'undefined') window.activeDrawCalls = 0;
                if (!this.useExternalRenderLoop) {
                    this.animationFrameId = requestAnimationFrame(this.renderFrameBound);
                }
                return;
            }
        }

        // Removed debug logging to reduce console spam

        gl.clearColor(0.0, 0.0, 0.0, 0.0);
        gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

        gl.enable(gl.BLEND);
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);

        if (this.texturedQuads.length > 0) {
            this._drawTexturedQuads();
            currentFrameDrawCalls = this.texturedQuads.length;
        }

        if (this.qualityConfig?.particles !== false) {
            if (this.particleSystems.length > 0) {
                gl.useProgram(this.particleProgram);
                gl.uniform2f(this.particleProgram.uniforms.u_resolution, gl.canvas.width, gl.canvas.height);
            }
            // At lower quality, skip particle physics updates on some frames
            // to reduce CPU cost. Particles are still drawn (stale positions)
            // so visually they just appear to move at a lower update rate.
            const particleInterval = this.qualityConfig?.particleUpdateInterval ?? 1;
            this._particleUpdateCounter = (this._particleUpdateCounter + 1) % particleInterval;
            const shouldUpdateParticles = this._particleUpdateCounter === 0;

            for (let i = 0; i < this.particleSystems.length; i++) {
                const ps = this.particleSystems[i];
                gl.uniform1f(this.particleProgram.uniforms.u_zIndex, ps.zIndex);
                gl.uniform3fv(
                    this.particleProgram.uniforms.u_color,
                    ps.themeConfig.color || DEFAULT_PARTICLE_COLOR,
                );
                if (shouldUpdateParticles) {
                    ps.update();
                }
                ps.bindBuffers(this.particleProgram);
                ps.draw();
                currentFrameDrawCalls++;
            }
        }

        this.lastFrameDrawCalls = currentFrameDrawCalls;
        if (typeof window !== 'undefined') {
            window.activeDrawCalls = currentFrameDrawCalls;
        }

        if (!this.useExternalRenderLoop) {
            this.animationFrameId = requestAnimationFrame(this.renderFrameBound);
        }
    }

    setEffectQuality(level) {
        const normalized = normalizeQuality(level);
        this.effectQuality = normalized;
        this.qualityConfig = getQualityConfig(this.effectQuality);
        this._frameSkipCounter = 0;
    }

    render() {
        this.renderFrame();
    }

    enableExternalRenderLoop(flag = true) {
        this.useExternalRenderLoop = flag;
        if (flag) {
            this.stop();
        }
    }

    /**
     * Add a custom particle system at runtime (for dynamic theme responses).
     * Starts the renderer if it is not running.
     * @param {number} numParticles
     * @param {Object} themeConfig
     * @returns {ParticleSystem|null}
     */
    addCustomParticles(numParticles, themeConfig) {
        if (!this._ensureContext()) return null;
        const system = new ParticleSystem(this.gl, numParticles, themeConfig);
        this.particleSystems.push(system);
        this.start();
        return system;
    }

    /**
     * Remove and dispose a dynamically added particle system.
     * @param {ParticleSystem} system
     */
    removeParticleSystem(system) {
        if (!system) return;
        const idx = this.particleSystems.indexOf(system);
        if (idx !== -1) {
            system.dispose();
            if (system.positionBuffer) this.gl.deleteBuffer(system.positionBuffer);
            if (system.sizeBuffer) this.gl.deleteBuffer(system.sizeBuffer);
            if (system.alphaBuffer) this.gl.deleteBuffer(system.alphaBuffer);
            this.particleSystems.splice(idx, 1);
            if (!this._hasContent()) this.stop();
        }
    }

    loadTheme(themeName) {
        console.log('[WebGLRenderer] loadTheme called:', themeName);

        console.log('[WebGLRenderer] Clearing theme-owned renderer resources');
        this.clearThemeResources();

        if (themeName === 'wolfhour') {
            if (!this._ensureContext()) return;
            // Background cosmic dust - very slow and subtle
            const cosmicDustBackConfig = {
                behavior: 'ambient',
                speed: 0.08,
                minSize: 0.5,
                maxSize: 1.2,
                minAlpha: 0.1,
                maxAlpha: 0.25,
                lifetime: Infinity,
                zIndex: -0.6,
                color: [0.7, 0.7, 0.7],
            };
            this.particleSystems.push(new ParticleSystem(this.gl, 120, cosmicDustBackConfig));

            // Mid-layer cosmic dust - slightly more visible
            const cosmicDustMidConfig = {
                behavior: 'ambient',
                speed: 0.12,
                minSize: 0.8,
                maxSize: 1.8,
                minAlpha: 0.15,
                maxAlpha: 0.35,
                lifetime: Infinity,
                zIndex: -0.4,
                color: [0.8, 0.8, 0.8],
            };
            this.particleSystems.push(new ParticleSystem(this.gl, 100, cosmicDustMidConfig));

            // Foreground cosmic dust - most visible
            const cosmicDustForeConfig = {
                behavior: 'ambient',
                speed: 0.15,
                minSize: 1.0,
                maxSize: 2.5,
                minAlpha: 0.2,
                maxAlpha: 0.45,
                lifetime: Infinity,
                zIndex: -0.2,
                color: [0.9, 0.9, 0.9],
            };
            this.particleSystems.push(new ParticleSystem(this.gl, 80, cosmicDustForeConfig));

            // Mystical floating orbs (larger, slower)
            const orbConfig = {
                behavior: 'firefly',
                speed: 0.06,
                minSize: 2.0,
                maxSize: 4.0,
                minAlpha: 0.15,
                maxAlpha: 0.4,
                lifetime: Infinity,
                zIndex: -0.35,
                color: [0.85, 0.85, 0.85],
            };
            this.particleSystems.push(new ParticleSystem(this.gl, 40, orbConfig));

            // Glowing embers - subtle but mystical
            const emberConfig = {
                behavior: 'firefly',
                speed: 0.1,
                minSize: 1.2,
                maxSize: 2.8,
                minAlpha: 0.25,
                maxAlpha: 0.55,
                lifetime: Infinity,
                zIndex: -0.3,
                color: [0.95, 0.95, 0.95],
            };
            this.particleSystems.push(new ParticleSystem(this.gl, 50, emberConfig));

            // Drifting wisps (horizontal movement)
            const wispConfig = {
                behavior: 'horizontal-drift',
                speed: 0.5,
                minSize: 1.5,
                maxSize: 3.5,
                minAlpha: 0.1,
                maxAlpha: 0.3,
                lifetime: Infinity,
                zIndex: -0.5,
                color: [0.75, 0.75, 0.75],
            };
            this.particleSystems.push(new ParticleSystem(this.gl, 60, wispConfig));

            this.start();
        } else if (this.texturedQuads.length > 0 || this.particleSystems.length > 0) {
            // Theme registered content through another path (e.g. addLayer) — keep rendering.
            this.start();
        } else {
            // Nothing to draw: park the loop instead of running an empty clear+rAF
            // chain every frame (SB-12a). addLayer() and the particle-creating
            // branches above re-start the loop the moment content appears.
            this.stop();
        }
    }
}
