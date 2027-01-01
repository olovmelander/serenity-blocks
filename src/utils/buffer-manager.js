/**
 * Buffer Manager - Manages WebGL buffer lifecycle
 */
export class BufferManager {
    constructor(gl) {
        this.gl = gl;
        this.buffers = new Set(); // Track all created buffers

        this.stats = {
            buffersCreated: 0,
            buffersDeleted: 0,
        };

        console.log('[BufferManager] Initialized');
    }

    /**
     * Create and track a buffer
     * @param {number} target - gl.ARRAY_BUFFER or gl.ELEMENT_ARRAY_BUFFER
     * @param {ArrayBuffer|TypedArray} data - Buffer data
     * @param {number} usage - gl.STATIC_DRAW, gl.DYNAMIC_DRAW, etc.
     * @returns {WebGLBuffer}
     */
    createBuffer(target, data, usage = this.gl.STATIC_DRAW) {
        const { gl } = this;
        const buffer = gl.createBuffer();

        if (!buffer) throw new Error('Cannot create a WebGL buffer.');
        try {
            gl.bindBuffer(target, buffer);
            gl.bufferData(target, data, usage);
            gl.bindBuffer(target, null);
        } catch (error) {
            // The handle is not yet registered with the manager.
            gl.deleteBuffer(buffer);
            throw error;
        }

        // Track buffer
        this.buffers.add(buffer);
        this.stats.buffersCreated++;

        console.log(`[BufferManager] Buffer created (${this.buffers.size} active)`);

        return buffer;
    }

    /**
     * Delete specific buffer
     * @param {WebGLBuffer} buffer - Buffer to delete
     */
    deleteBuffer(buffer) {
        if (this.buffers.has(buffer)) {
            this.gl.deleteBuffer(buffer);
            this.buffers.delete(buffer);
            this.stats.buffersDeleted++;

            console.log(`[BufferManager] Buffer deleted (${this.buffers.size} remaining)`);
        }
    }

    /**
     * Get statistics
     * @returns {Object}
     */
    getStats() {
        return {
            ...this.stats,
            activeBuffers: this.buffers.size,
        };
    }

    /**
     * Log status
     */
    logStatus() {
        const stats = this.getStats();

        console.group('[BufferManager] Status');
        console.log(`Active Buffers: ${stats.activeBuffers}`);
        console.log(`Created: ${stats.buffersCreated}, Deleted: ${stats.buffersDeleted}`);
        console.groupEnd();
    }

    /**
     * Clean up all buffers
     */
    cleanup() {
        console.log(`[BufferManager] Cleaning up ${this.buffers.size} buffers...`);

        for (const buffer of this.buffers) {
            this.gl.deleteBuffer(buffer);
            this.stats.buffersDeleted++;
        }

        this.buffers.clear();

        console.log('✅ [BufferManager] All buffers cleaned up');
    }
}
