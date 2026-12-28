export class TexturedQuad {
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
