import {
    describe, expect, it, vi,
} from 'vitest';
import { createPhaserGame } from '../../src/rendering/phaser/game-boot.js';

function runtime() {
    const discover = vi.fn(function discoverFormats() {
        return { IMG: true, ETC: this.gl };
    });
    function WebGLRenderer(game) {
        this.game = game;
        this.gl = {};
        this.compression = this.getCompressedTextures();
    }
    WebGLRenderer.prototype.getCompressedTextures = discover;
    function Game({ callbacks = {} }) {
        this.config = callbacks;
        this.config.preBoot?.(this);
        this.renderer = new WebGLRenderer(this);
        this.config.postBoot?.(this);
    }
    const Phaser = { VERSION: '4.2.1', Renderer: { WebGL: { WebGLRenderer } }, Game };
    return { Phaser, api: WebGLRenderer.prototype, discover };
}

describe('Phaser texture capabilities during board boot', () => {
    it('does no synchronous format scan until first use and keeps the table per context', () => {
        const { Phaser, api, discover } = runtime();
        const a = createPhaserGame(Phaser, {}).renderer;
        const b = createPhaserGame(Phaser, {}).renderer;
        expect(api.getCompressedTextures).toBe(discover);
        expect(discover).not.toHaveBeenCalled();
        const formats = a.compression;
        expect(formats.ETC).toBe(a.gl);
        expect(a.compression).toBe(formats);
        expect(discover).toHaveBeenCalledTimes(1);
        expect(b.compression.ETC).toBe(b.gl);
        expect(discover).toHaveBeenCalledTimes(2);
    });

    it.each([false, true])('uses the restored table after context loss (first read %s)', (read) => {
        const { Phaser, discover } = runtime();
        const { renderer } = createPhaserGame(Phaser, {});
        if (read) expect(renderer.compression.IMG).toBe(true);
        renderer.gl = {};
        // Phaser's context-restored handler overwrites the table unconditionally.
        const restored = renderer.getCompressedTextures();
        renderer.compression = restored;
        expect(renderer.compression).toBe(restored);
        expect(renderer.compression.ETC).toBe(renderer.gl);
        expect(discover).toHaveBeenCalledTimes(read ? 2 : 1);
    });

    it('preserves callbacks and leaves unrelated games alone even during nested boot', () => {
        const { Phaser, api, discover } = runtime();
        const postBoot = vi.fn();
        let nested;
        const preBoot = vi.fn(() => {
            const external = new Phaser.Game({});
            expect(discover).toHaveBeenCalledTimes(1);
            expect(external.renderer.compression.ETC).toBe(external.renderer.gl);
            nested = createPhaserGame(Phaser, {});
        });
        const callbacks = Object.freeze({ preBoot, postBoot });
        const game = createPhaserGame(Phaser, { callbacks });
        expect(preBoot).toHaveBeenCalledTimes(1);
        expect(preBoot.mock.calls[0][0]).toBe(game);
        expect(preBoot.mock.contexts[0]).toBe(game.config);
        expect(postBoot).toHaveBeenCalledTimes(1);
        expect(postBoot.mock.calls[0][0]).toBe(game);
        expect(api.getCompressedTextures).toBe(discover);
        expect(discover).toHaveBeenCalledTimes(1);
        expect(nested.renderer.compression.ETC).toBe(nested.renderer.gl);
        expect(game.renderer.compression.ETC).toBe(game.renderer.gl);
        expect(discover).toHaveBeenCalledTimes(3);
    });

    it('restores the original method when construction throws', () => {
        const { Phaser, api, discover } = runtime();
        const preBoot = () => { throw new Error('driver unavailable'); };
        expect(() => createPhaserGame(Phaser, { callbacks: { preBoot } })).toThrow('driver unavailable');
        expect(api.getCompressedTextures).toBe(discover);
    });

    it('uses the ordinary constructor for other versions or an immutable renderer', () => {
        const { Phaser, api, discover } = runtime();
        createPhaserGame({ ...Phaser, VERSION: 'other' }, {});
        Object.freeze(api);
        createPhaserGame(Phaser, {});
        expect(discover).toHaveBeenCalledTimes(2);
    });
});
