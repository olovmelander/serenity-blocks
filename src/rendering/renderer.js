// =================================================================================
// RENDERER.JS - WebGL Rendering Engine for Serenity Blocks
// =================================================================================

import { getQualityConfig, normalizeQuality } from '../utils/quality.js';
import { throttle } from '../utils/performance-utils.js';
import { TextureManager, BufferManager } from '../utils/texture-manager.js';
import { gpuResilience } from '../utils/gpu-context-resilience.js';
import { eventBus, EVENTS } from '../events/event-bus.js';
import { TexturedQuad } from './background-textured-quad.js';
import { ParticleSystem } from './background-particle-system.js';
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
        // A requestAnimationFrame handle can wrap to zero.
        this.animationFrameId = null;
        this.useExternalRenderLoop = false;
        this.effectQuality = 'High';
        this.qualityConfig = getQualityConfig(this.effectQuality);
        this._frameSkipCounter = 0;
        this._particleUpdateCounter = 0;
        this.lastFrameDrawCalls = 0;

        if (!deferContext) this.prepareForThemes();
    }

    // The menu can boot without this surface. Prepare before a world
    // starts submitting frames so later switches reuse a ready context.
    prepareForThemes() {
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
                this._restoreRetryAt = 0;
                // GL ignores deletes during loss. After restore the old
                // handles would be invalid in the new context.
                this.textureManager.cleanup();
                this.bufferManager.cleanup();
                this._releaseLayerHandles();
                this.sharedPositionBuffer = null;
                this.sharedTexcoordBuffer = null;
                this.textureProgram = null;
                this.particleProgram = null;
            },
            onRestored: () => {
                this._restoreDelay = 250;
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

    _releaseSharedBuffers() {
        if (this.sharedPositionBuffer) this.gl.deleteBuffer(this.sharedPositionBuffer);
        if (this.sharedTexcoordBuffer) this.gl.deleteBuffer(this.sharedTexcoordBuffer);
        this.sharedPositionBuffer = null;
        this.sharedTexcoordBuffer = null;
    }

    _initializeSharedBuffers() {
        this._releaseSharedBuffers();
        this.sharedPositionBuffer = this.gl.createBuffer();
        if (!this.sharedPositionBuffer) throw new Error('Cannot create the background position buffer.');
        this.gl.bindBuffer(this.gl.ARRAY_BUFFER, this.sharedPositionBuffer);
        const positions = [-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1];
        this.gl.bufferData(this.gl.ARRAY_BUFFER, new Float32Array(positions), this.gl.STATIC_DRAW);

        this.sharedTexcoordBuffer = this.gl.createBuffer();
        if (!this.sharedTexcoordBuffer) throw new Error('Cannot create the background texture coordinate buffer.');
        this.gl.bindBuffer(this.gl.ARRAY_BUFFER, this.sharedTexcoordBuffer);
        const texcoords = [0, 1, 1, 1, 0, 0, 0, 0, 1, 1, 1, 0];
        this.gl.bufferData(this.gl.ARRAY_BUFFER, new Float32Array(texcoords), this.gl.STATIC_DRAW);
    }

    _rebuildAfterContextRestore() {
        if (this._disposed) return;
        try {
            // Layers may have been added during the wait for a retry.
            this._releaseLayerHandles();
            this._initializeProgramsAndState();
            this._initializeResourceManagers();
            this._initializeSharedBuffers();
            this.texturedQuads.forEach((quad) => quad.restoreAfterLoss());
            this.particleSystems.forEach((system) => system.restoreBuffers());
            this.resize();
            this._restoreRetryAt = 0;
            this._contextLost = false;
        } catch (error) {
            // Retain CPU state and reuse the existing frame loop, including when parked.
            this._contextLost = true;
            this._releaseLayerHandles();
            this._releaseSharedBuffers();
            this._disposePrograms();
            if (!this._restoreRetryAt) console.warn('[WebGLRenderer] Will retry context recovery', error);
            this._restoreRetryAt = performance.now() + this._restoreDelay;
            this._restoreDelay = Math.min(this._restoreDelay * 2, 5000);
        }
    }

    _releaseLayerHandles() {
        this.texturedQuads.forEach((quad) => {
            if (quad.texture) this.gl.deleteTexture(quad.texture);
            quad.texture = null;
        });
        this.particleSystems.forEach((ps) => ps.releaseBuffers());
    }

    clearThemeResources() {
        if (!this.gl) return;
        this.stop();
        this._releaseLayerHandles();
        this.particleSystems.forEach((ps) => ps.dispose());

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
        if (!this.prepareForThemes()) return;
        const quad = new TexturedQuad(this.gl, sourceCanvas, zIndex);
        this.texturedQuads.push(quad);
        this.texturedQuads.sort((a, b) => a.zIndex - b.zIndex);
        // A theme that loaded with nothing to draw leaves the render loop parked
        // (SB-12); wake it now that there is content.
        if (this.animationFrameId === null && !this.useExternalRenderLoop) {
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
        if (this.animationFrameId !== null) {
            this.stop();
        }
        if (this.useExternalRenderLoop || !this._hasContent()) {
            return;
        }

        this.animationFrameId = requestAnimationFrame(this.renderFrameBound);
    }

    stop() {
        if (this.animationFrameId !== null) {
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

        this._releaseSharedBuffers();
        this._restoreRetryAt = 0;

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

        let draws = 0;
        for (let i = 0; i < this.texturedQuads.length; i++) {
            const quad = this.texturedQuads[i];
            gl.activeTexture(gl.TEXTURE0);

            // Push zIndex separately instead of duplicating geometry
            gl.uniform1f(textureProgram.uniforms.u_zIndex, quad.zIndex);

            if (quad.draw()) draws++;
        }

        if (posAttrib >= 0) gl.disableVertexAttribArray(posAttrib);
        if (texAttrib >= 0) gl.disableVertexAttribArray(texAttrib);
        return draws;
    }

    renderFrame() {
        // Phaser still calls us while the active theme draws on its own
        // canvas. Removing the last layer clears this surface in stop().
        if (!this._hasContent()) return;
        const { gl } = this;
        let currentFrameDrawCalls = 0;

        if (this._restoreRetryAt && performance.now() >= this._restoreRetryAt) this._rebuildAfterContextRestore();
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
            currentFrameDrawCalls = this._drawTexturedQuads();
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
        if (!this.prepareForThemes()) return null;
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
            system.releaseBuffers();
            this.particleSystems.splice(idx, 1);
            if (!this._hasContent()) this.stop();
        }
    }

    loadTheme(themeName) {
        console.log('[WebGLRenderer] loadTheme called:', themeName);

        console.log('[WebGLRenderer] Clearing theme-owned renderer resources');
        this.clearThemeResources();

        if (themeName === 'wolfhour') {
            if (!this.prepareForThemes()) return;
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
