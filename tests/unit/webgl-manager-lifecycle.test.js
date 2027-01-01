import {
    afterEach, beforeEach, expect, it, vi,
} from 'vitest';
import { BufferManager, TextureManager } from '../../src/utils/texture-manager.js';

function context() {
    return {
        createTexture: vi.fn(() => ({})),
        deleteTexture: vi.fn(),
        bindTexture: vi.fn(),
        texParameteri: vi.fn(),
        texImage2D: vi.fn(),
        createBuffer: vi.fn(() => ({})),
        deleteBuffer: vi.fn(),
        bindBuffer: vi.fn(),
        bufferData: vi.fn(),
    };
}

const image = { width: 4, height: 4 };

beforeEach(() => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

it('uploads a concurrent URL once and allows a retry after a shared failure', async () => {
    const gl = context();
    const cache = new TextureManager(gl);
    const load = vi.spyOn(cache, 'loadImage').mockResolvedValue(image)
        .mockRejectedValueOnce(new Error('decode failed'));
    const request = () => cache.loadTexture('same');
    const failed = await Promise.allSettled([request(), request()]);
    expect(failed.map((item) => item.status)).toEqual(['rejected', 'rejected']);
    const [first, second] = await Promise.all([request(), request()]);
    expect(load).toHaveBeenCalledTimes(2);
    expect(gl.createTexture).toHaveBeenCalledOnce();
    expect(second).toBe(first);
    cache.cleanup();
    expect(gl.deleteTexture).toHaveBeenCalledExactlyOnceWith(first);
});

it('cannot publish a late image after cleanup or evict the replacement request', async () => {
    const gl = context();
    const cache = new TextureManager(gl);
    const old = Promise.withResolvers();
    const fresh = Promise.withResolvers();
    const load = vi.spyOn(cache, 'loadImage').mockReturnValueOnce(old.promise).mockReturnValue(fresh.promise);
    const original = cache.loadTexture('world');
    cache.cleanup();
    const replacement = cache.loadTexture('world');
    old.resolve(image);
    await expect(original).rejects.toMatchObject({ name: 'AbortError' });
    expect(gl.createTexture).not.toHaveBeenCalled();
    const joined = cache.loadTexture('world');
    fresh.resolve(image);
    expect(await joined).toBe(await replacement);
    expect(load).toHaveBeenCalledTimes(2);
    cache.cleanup();
});

it('does not track a null allocation during context loss', () => {
    const gl = context();
    gl.createTexture.mockReturnValue(null);
    gl.createBuffer.mockReturnValue(null);
    const textures = new TextureManager(gl);
    const buffers = new BufferManager(gl);
    expect(() => textures.createTextureFromCanvas(image)).toThrow('Cannot create a WebGL texture');
    expect(() => buffers.createBuffer(1, new Float32Array(2))).toThrow('Cannot create a WebGL buffer');
    expect(gl.texImage2D).not.toHaveBeenCalled();
    expect(gl.bufferData).not.toHaveBeenCalled();
    expect(textures.getStats().activeTextures).toBe(0);
    expect(buffers.getStats().activeBuffers).toBe(0);
});

it('deletes an untracked handle when an upload throws', () => {
    const gl = context();
    gl.texImage2D.mockImplementation(() => { throw new Error('upload'); });
    gl.bufferData.mockImplementation(() => { throw new Error('data'); });
    expect(() => new TextureManager(gl).createTextureFromCanvas(image)).toThrow('upload');
    expect(gl.deleteTexture).toHaveBeenCalledExactlyOnceWith(gl.createTexture.mock.results[0].value);
    expect(() => new BufferManager(gl).createBuffer(1, new Float32Array(2))).toThrow('data');
    expect(gl.deleteBuffer).toHaveBeenCalledExactlyOnceWith(gl.createBuffer.mock.results[0].value);
});

it('does not evict a reloaded texture using its old position in the cache', async () => {
    const gl = context();
    const cache = new TextureManager(gl, { maxTextures: 2 });
    vi.spyOn(cache, 'loadImage').mockResolvedValue(image);
    await cache.loadTexture('first');
    await cache.loadTexture('second');
    cache.deleteTexture('first');
    const newest = await cache.loadTexture('first');
    await cache.loadTexture('third');
    expect(cache.get('first')).toBe(newest);
    expect(cache.has('second')).toBe(false);
    cache.cleanup();
});

it('counts bulk releases exactly once even across repeated teardown', () => {
    const gl = context();
    const textures = new TextureManager(gl);
    const buffers = new BufferManager(gl);
    for (let i = 0; i < 10; i++) {
        textures.createTextureFromCanvas(image);
        buffers.createBuffer(1, new Float32Array(2));
    }
    for (let i = 0; i < 2; i++) {
        textures.cleanup();
        buffers.cleanup();
    }
    expect(gl.deleteTexture).toHaveBeenCalledTimes(10);
    expect(gl.deleteBuffer).toHaveBeenCalledTimes(10);
    expect(textures.getStats()).toMatchObject({ activeTextures: 0, texturesCreated: 10, texturesDeleted: 10 });
    expect(buffers.getStats()).toMatchObject({ activeBuffers: 0, buffersCreated: 10, buffersDeleted: 10 });
});
