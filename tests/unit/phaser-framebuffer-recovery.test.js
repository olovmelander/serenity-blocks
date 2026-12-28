import { createRequire } from 'node:module';
import { EventEmitter } from 'node:events';
import { expect, it, vi } from 'vitest';
import { phaserBoardRuntimeConfig } from '../../src/rendering/phaser/frame-rate-policy.js';

const require = createRequire(import.meta.url);
const Framebuffer = require('../../node_modules/phaser/src/renderer/webgl/wrappers/WebGLFramebufferWrapper.js');
const lost = require('../../node_modules/phaser/src/renderer/events/LOSE_WEBGL_EVENT.js');

function boot() {
    const gl = {
        COLOR_ATTACHMENT0: 36064,
        FRAMEBUFFER_COMPLETE: 36053,
        checkFramebufferStatus: () => 36053,
        createFramebuffer: () => ({}),
        createRenderbuffer: () => ({}),
        deleteFramebuffer: vi.fn(),
        deleteRenderbuffer: vi.fn(),
        framebufferRenderbuffer: vi.fn(),
        framebufferTexture2D: vi.fn(),
        renderbufferStorage: vi.fn(),
    };
    const renderer = Object.assign(new EventEmitter(), {
        gl,
        glWrapper: { updateBindingsFramebuffer: vi.fn(), updateBindingsRenderbuffer: vi.fn() },
        glFramebufferWrappers: [],
    });
    const game = { renderer, loop: {}, events: new EventEmitter() };
    const { postBoot } = phaserBoardRuntimeConfig({}, 0).callbacks;
    postBoot(game);
    return { renderer, gl };
}

it('recreates framebuffers on a restored board without deleting handles from the lost context', () => {
    const { renderer, gl } = boot();
    const other = boot().renderer;
    const texture = {
        width: 400, height: 800, webGLTexture: {}, resize: vi.fn(),
    };
    const board = new Framebuffer(renderer, [texture], true, true);
    const canvas = new Framebuffer(renderer, [], false, false);
    const unaffected = new Framebuffer(other, [{ ...texture }], true, false);
    const original = unaffected.webGLFramebuffer;
    renderer.glFramebufferWrappers.push(canvas, board);
    other.glFramebufferWrappers.push(unaffected);

    for (let i = 0; i < 3; i++) {
        const previous = board.webGLFramebuffer;
        const depth = board.attachments[1].renderbuffer;
        renderer.emit(lost, renderer);
        texture.webGLTexture = {};
        renderer.glFramebufferWrappers.forEach((wrapper) => wrapper.createResource());
        expect(gl.deleteFramebuffer).not.toHaveBeenCalled();
        expect(gl.deleteRenderbuffer).not.toHaveBeenCalled();
        expect(board.webGLFramebuffer).not.toBe(previous);
        expect(board.attachments[1].renderbuffer).not.toBe(depth);
        expect(board.renderTexture).toBe(texture);
        expect(canvas.webGLFramebuffer).toBeNull();
        expect(unaffected.webGLFramebuffer).toBe(original);
    }

    // A normal resize must still retire both resources on the live context.
    const current = board.webGLFramebuffer;
    const depth = board.attachments[1].renderbuffer;
    board.resize(800, 1600);
    expect(gl.deleteFramebuffer).toHaveBeenCalledExactlyOnceWith(current);
    expect(gl.deleteRenderbuffer).toHaveBeenCalledExactlyOnceWith(depth);
});
