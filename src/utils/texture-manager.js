/**
 * @fileoverview Texture Manager - GPU texture lifecycle management
 *
 * Manages WebGL texture creation, caching, and disposal to prevent GPU memory leaks.
 * Tracks texture usage and ensures proper cleanup.
 *
 * @example
 * import { TextureManager } from './utils/texture-manager.js';
 *
 * const texManager = new TextureManager(gl);
 *
 * // Load texture
 * const texture = await texManager.loadTexture('/assets/bg.jpg');
 *
 * // Use texture...
 *
 * // Clean up
 * texManager.cleanup();
 */

export { BufferManager } from './buffer-manager.js';

/**
 * Texture Manager - Manages WebGL texture lifecycle and GPU memory
 */
export class TextureManager {
    constructor(gl, options = {}) {
        this.gl = gl;
        this.textures = new Map(); // url -> { texture, width, height, timestamp }
        this.maxTextures = options.maxTextures || 20;
        this.textureOrder = []; // LRU tracking
        this.pendingLoads = null;

        // Statistics
        this.stats = {
            texturesCreated: 0,
            texturesDeleted: 0,
            cacheHits: 0,
            cacheMisses: 0,
            totalGPUMemory: 0, // Estimated bytes
        };

        console.log(`[TextureManager] Initialized (max: ${this.maxTextures} textures)`);
    }

    /**
     * Load texture from URL
     * @param {string} url - Image URL
     * @param {Object} options - Texture options
     * @returns {Promise<WebGLTexture>}
     */
    async loadTexture(url, options = {}) {
        // Check cache first
        if (this.textures.has(url)) {
            this.stats.cacheHits++;
            this.updateLRU(url);
            console.log(`[TextureManager] Texture cache hit: ${url}`);
            return this.textures.get(url).texture;
        }

        // The cache key is the URL. Share the upload as well as the result.
        // Cleanup retires the whole map so an old completion can never remove
        // a request belonging to the restored context.
        this.pendingLoads ??= new Map();
        const pending = this.pendingLoads;
        if (pending.has(url)) {
            this.stats.cacheHits++;
            return pending.get(url);
        }
        const request = this._uploadUrl(url, options, pending);
        pending.set(url, request);
        try {
            return await request;
        } finally {
            pending.delete(url);
        }
    }

    async _uploadUrl(url, options, pending) {
        this.stats.cacheMisses++;
        console.log(`[TextureManager] Loading texture: ${url}`);

        try {
            const startTime = performance.now();

            // Load image
            const image = await this.loadImage(url);
            if (this.pendingLoads !== pending) {
                throw new DOMException('Texture load cancelled by renderer cleanup', 'AbortError');
            }

            // Create WebGL texture
            const texture = this.createTexture(image, options);

            const loadTime = performance.now() - startTime;
            const memorySize = this.estimateTextureSize(image.width, image.height);

            // Store in cache
            this.textures.set(url, {
                texture,
                width: image.width,
                height: image.height,
                timestamp: Date.now(),
                memorySize,
            });

            this.textureOrder.push(url);
            this.stats.texturesCreated++;
            this.stats.totalGPUMemory += memorySize;

            console.log(`[TextureManager] Texture loaded: ${url} (${image.width}x${image.height}) in ${loadTime.toFixed(2)}ms`);
            console.log(`[TextureManager] GPU Memory: ${(this.stats.totalGPUMemory / 1024 / 1024).toFixed(2)}MB (${this.textures.size} textures)`);

            // Evict old textures if needed
            this.evictIfNeeded();

            return texture;
        } catch (error) {
            if (error?.name !== 'AbortError') console.error(`[TextureManager] Failed to load texture: ${url}`, error);
            throw error;
        }
    }

    /**
     * Load image from URL
     * @private
     */
    loadImage(url) {
        return new Promise((resolve, reject) => {
            const img = new Image();
            img.crossOrigin = 'anonymous';
            img.onload = () => resolve(img);
            img.onerror = () => reject(new Error(`Failed to load image: ${url}`));
            img.src = url;
        });
    }

    /**
     * Create WebGL texture from image
     * @private
     */
    createTexture(image, options = {}) {
        const { gl } = this;
        const texture = gl.createTexture();

        if (!texture) throw new Error('Cannot create a WebGL texture.');
        try {
            gl.bindTexture(gl.TEXTURE_2D, texture);

            // Set texture parameters
            const {
                wrapS = gl.CLAMP_TO_EDGE,
                wrapT = gl.CLAMP_TO_EDGE,
                minFilter = gl.LINEAR,
                magFilter = gl.LINEAR,
                generateMipmaps = false,
            } = options;

            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrapS);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrapT);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, minFilter);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, magFilter);

            // Upload image data
            gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);

            // Generate mipmaps if requested
            if (generateMipmaps) {
                gl.generateMipmap(gl.TEXTURE_2D);
            }

            gl.bindTexture(gl.TEXTURE_2D, null);
        } catch (error) {
            // The handle is not yet registered with the manager.
            gl.deleteTexture(texture);
            throw error;
        }

        return texture;
    }

    /**
     * Create texture from canvas
     * @param {HTMLCanvasElement} canvas - Canvas element
     * @param {Object} options - Texture options
     * @returns {WebGLTexture}
     */
    createTextureFromCanvas(canvas, options = {}) {
        const key = `canvas_${Date.now()}_${Math.random()}`;

        const texture = this.createTexture(canvas, options);
        const memorySize = this.estimateTextureSize(canvas.width, canvas.height);

        this.textures.set(key, {
            texture,
            width: canvas.width,
            height: canvas.height,
            timestamp: Date.now(),
            memorySize,
        });

        this.textureOrder.push(key);
        this.stats.texturesCreated++;
        this.stats.totalGPUMemory += memorySize;

        console.log(`[TextureManager] Canvas texture created: ${canvas.width}x${canvas.height}`);

        this.evictIfNeeded();

        return texture;
    }

    /**
     * Update LRU order
     * @private
     */
    updateLRU(url) {
        const index = this.textureOrder.indexOf(url);
        if (index > -1) {
            this.textureOrder.splice(index, 1);
            this.textureOrder.push(url);
        }
    }

    /**
     * Estimate texture memory size
     * @private
     */
    estimateTextureSize(width, height) {
        // RGBA = 4 bytes per pixel
        return width * height * 4;
    }

    /**
     * Evict oldest textures if cache is full
     * @private
     */
    evictIfNeeded() {
        while (this.textures.size > this.maxTextures) {
            const oldestUrl = this.textureOrder.shift();

            if (!oldestUrl) break;

            this.deleteTexture(oldestUrl);
        }
    }

    /**
     * Delete specific texture
     * @param {string} url - Texture URL or key
     */
    deleteTexture(url) {
        const entry = this.textures.get(url);

        if (entry) {
            // Delete WebGL texture
            this.gl.deleteTexture(entry.texture);

            // Update stats
            this.stats.texturesDeleted++;
            this.stats.totalGPUMemory -= entry.memorySize;

            // Remove from cache
            this.textures.delete(url);
            const index = this.textureOrder.indexOf(url);
            if (index >= 0) this.textureOrder.splice(index, 1);

            console.log(`[TextureManager] Texture deleted: ${url} (${this.textures.size} remaining)`);
        }
    }

    /**
     * Check if texture is cached
     * @param {string} url - Texture URL
     * @returns {boolean}
     */
    has(url) {
        return this.textures.has(url);
    }

    /**
     * Get cached texture
     * @param {string} url - Texture URL
     * @returns {WebGLTexture|null}
     */
    get(url) {
        const entry = this.textures.get(url);
        if (entry) {
            this.updateLRU(url);
            return entry.texture;
        }
        return null;
    }

    /**
     * Get texture info
     * @param {string} url - Texture URL
     * @returns {Object|null}
     */
    getInfo(url) {
        return this.textures.get(url) || null;
    }

    /**
     * Get all texture info
     * @returns {Array}
     */
    getAllInfo() {
        return Array.from(this.textures.entries()).map(([url, info]) => ({
            url,
            width: info.width,
            height: info.height,
            memoryMB: (info.memorySize / 1024 / 1024).toFixed(2),
            age: Date.now() - info.timestamp,
            lruPosition: this.textureOrder.indexOf(url),
        }));
    }

    /**
     * Get statistics
     * @returns {Object}
     */
    getStats() {
        return {
            ...this.stats,
            activeTextures: this.textures.size,
            maxTextures: this.maxTextures,
            memoryMB: (this.stats.totalGPUMemory / 1024 / 1024).toFixed(2),
            hitRate: this.stats.cacheHits + this.stats.cacheMisses > 0
                ? `${((this.stats.cacheHits / (this.stats.cacheHits + this.stats.cacheMisses)) * 100).toFixed(2)}%`
                : '0.00%',
        };
    }

    /**
     * Log status to console
     */
    logStatus() {
        const stats = this.getStats();

        console.group('[TextureManager] Status');
        console.log(`Textures: ${stats.activeTextures}/${stats.maxTextures}`);
        console.log(`GPU Memory: ${stats.memoryMB}MB`);
        console.log(`Created: ${stats.texturesCreated}, Deleted: ${stats.texturesDeleted}`);
        console.log(`Hit Rate: ${stats.hitRate}`);
        console.table(this.getAllInfo());
        console.groupEnd();
    }

    /**
     * Clean up all textures
     */
    cleanup() {
        console.log(`[TextureManager] Cleaning up ${this.textures.size} textures...`);

        this.pendingLoads?.clear();
        this.pendingLoads = null;

        // Delete all textures
        for (const entry of this.textures.values()) {
            this.gl.deleteTexture(entry.texture);
            this.stats.texturesDeleted++;
        }

        // Clear tracking
        this.textures.clear();
        this.textureOrder = [];
        this.stats.totalGPUMemory = 0;

        console.log('✅ [TextureManager] All textures cleaned up');
    }
}
