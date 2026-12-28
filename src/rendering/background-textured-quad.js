export class TexturedQuad {
    constructor(gl, sourceCanvas, zIndex) {
        this.gl = gl;
        this.source = sourceCanvas;
        this.zIndex = zIndex;
        this._retryAt = 0;
        this.texture = null;
        if (!gl.isContextLost?.()) this.restoreTexture();
        this._dirty = true;
    }

    restoreTexture() {
        const { gl, source } = this;
        const texture = gl.createTexture();
        if (!texture) throw new Error('Cannot create a background layer texture.');
        try {
            gl.bindTexture(gl.TEXTURE_2D, texture);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);

            gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
            gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
            gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
        } catch (error) {
            gl.deleteTexture(texture);
            throw error;
        }
        this.texture = texture;
        this.sourceWidth = source.width;
        this.sourceHeight = source.height;
    }

    restoreAfterLoss() {
        this.texture = null;
        this._retryAt = 0;
        this._tryUpload();
    }

    _tryUpload() {
        if (this._retryAt && performance.now() < this._retryAt) return;
        try {
            if (this.texture) this.updateTexture();
            else this.restoreTexture();
            this._retryAt = 0;
            this._dirty = false;
        } catch (error) {
            // Keep the last good image when available. A bad source must not park other layers.
            if (!this._retryAt) console.warn('[WebGLRenderer] Retrying background texture upload', error);
            this._retryAt = performance.now() + 250;
        }
    }

    draw() {
        const { gl } = this;
        if (this._dirty || !this.texture) this._tryUpload();
        if (!this.texture) return false;
        gl.bindTexture(gl.TEXTURE_2D, this.texture);
        gl.drawArrays(gl.TRIANGLES, 0, 6);
        return true;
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
        gl.bindTexture(gl.TEXTURE_2D, this.texture);

        // If the source canvas resized, reallocate the texture; otherwise just upload new pixels
        if (this.sourceWidth !== this.source.width || this.sourceHeight !== this.source.height) {
            gl.texImage2D(
                gl.TEXTURE_2D,
                0,
                gl.RGBA,
                gl.RGBA,
                gl.UNSIGNED_BYTE,
                this.source,
            );
            this.sourceWidth = this.source.width;
            this.sourceHeight = this.source.height;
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
