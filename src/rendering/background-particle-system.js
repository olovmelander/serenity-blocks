export class ParticleSystem {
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
        if (gl.isContextLost?.()) return;
        const allocate = () => {
            const buffer = gl.createBuffer();
            if (!buffer) throw new Error('Cannot create a background particle buffer.');
            return buffer;
        };
        try {
            this.positionBuffer = allocate();
            this.sizeBuffer = allocate();
            this.alphaBuffer = allocate();
        } catch (error) {
            this.releaseBuffers();
            throw error;
        }
        // A new context needs every buffer even if the next tick skips physics.
        this.attribLocations = null;
        this.positionBufferDirty = true;
        this.sizeBufferDirty = true;
        this.alphaBufferDirty = true;
    }

    releaseBuffers() {
        if (this.positionBuffer) this.gl.deleteBuffer(this.positionBuffer);
        if (this.sizeBuffer) this.gl.deleteBuffer(this.sizeBuffer);
        if (this.alphaBuffer) this.gl.deleteBuffer(this.alphaBuffer);
        this.positionBuffer = null;
        this.sizeBuffer = null;
        this.alphaBuffer = null;
        this.attribLocations = null;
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
                const fadeOutTime = this.blinkInfo[blinkOffset + 4];
                const maxAlpha = config.maxAlpha || 1.0;

                timer -= 16.67; // Approximate ms per frame
                if (timer <= 0) {
                    blinkState = (blinkState + 1) % 4;
                    this.blinkInfo[blinkOffset] = blinkState;
                    timer = this.blinkInfo[blinkOffset + 2 + blinkState];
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
                default: // DARK
                    this.alphas[i] = 0;
                    break;
                }
            } else if (this.behavior === 'ambient') {
                this.positions[i * 2] += this.velocities[i * 2];
                this.positions[i * 2 + 1] += this.velocities[i * 2 + 1];

                if (this.positions[i * 2] < 0 || this.positions[i * 2] > width) this.velocities[i * 2] *= -1;
                if (this.positions[i * 2 + 1] < 0 || this.positions[i * 2 + 1] > height) {
                    this.velocities[i * 2 + 1] *= -1;
                }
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
