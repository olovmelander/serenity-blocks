import {
    afterEach, expect, it, vi,
} from 'vitest';
import {
    Group, Mesh, MeshBasicNodeMaterial, PlaneGeometry, Scene, Texture, WebGPURenderer,
} from 'three/webgpu';
import { BaseTheme } from '../../src/themes/base-theme.js';

afterEach(() => vi.restoreAllMocks());

const release = (group) => BaseTheme.prototype.disposeThreeJSGroup.call({ name: 'test' }, group);

it('releases shared geometry, materials and texture aliases once per group', () => {
    const group = new Group();
    const geometry = new PlaneGeometry();
    const map = new Texture();
    const material = new MeshBasicNodeMaterial();
    material.map = map;
    material.uniforms = { image: { value: map } };
    const other = new MeshBasicNodeMaterial();
    other.map = map;
    const spies = [geometry, material, other, map].map((item) => vi.spyOn(item, 'dispose'));
    for (let i = 0; i < 64; i++) group.add(new Mesh(geometry, [material, other]));
    release(group);
    for (const dispose of spies) expect(dispose).toHaveBeenCalledOnce();
});

it('keeps releasing resources and detaches the group when a disposer fails', () => {
    const parent = new Scene();
    const group = new Group();
    parent.add(group);
    const mesh = new Mesh(new PlaneGeometry(), new MeshBasicNodeMaterial());
    group.add(mesh);
    const failure = new Error('test loss');
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.spyOn(mesh.geometry, 'dispose').mockImplementation(() => { throw failure; });
    const dispose = vi.spyOn(mesh.material, 'dispose');
    release(group);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('test'), failure);
    expect(dispose).toHaveBeenCalledOnce();
    expect(group.parent).toBeNull();
});

it('leaves inherited texture slots alone and releases own uniform textures', () => {
    const own = new Texture();
    const borrowed = new Texture();
    const disposeOwn = vi.spyOn(own, 'dispose');
    const disposeBorrowed = vi.spyOn(borrowed, 'dispose');
    const material = Object.create({ map: borrowed });
    material.uniforms = Object.create({ inherited: { value: borrowed } });
    material.uniforms.local = { value: own };
    release({ traverse: (visit) => visit({ material }) });
    expect(disposeBorrowed).not.toHaveBeenCalled();
    expect(disposeOwn).toHaveBeenCalledOnce();
});

class DisposableTheme extends BaseTheme {}

function coldRenderer() {
    // Exercise Three's real init, loop setter and disposal without a GPU or a DOM.
    const renderer = new WebGPURenderer({ canvas: { width: 8, height: 8, style: {} }, forceWebGL: true });
    const error = new Error('test backend unavailable');
    const init = vi.spyOn(renderer.backend, 'init').mockRejectedValue(error);
    const loop = vi.spyOn(renderer, 'setAnimationLoop');
    const dispose = vi.spyOn(renderer, 'dispose');
    return {
        renderer, init, loop, dispose, error,
    };
}

it('does not start an unused r188 renderer while cancelling or disposing it', async () => {
    const theme = new DisposableTheme('cold');
    const {
        renderer, init, loop, dispose,
    } = coldRenderer();
    theme.renderer = renderer;
    expect(renderer.initialized).toBe(false);
    theme.cancelAnimationFrames();
    await theme.disposeRenderer();
    expect(init).not.toHaveBeenCalled();
    expect(loop).not.toHaveBeenCalled();
    expect(dispose).toHaveBeenCalledOnce();
    expect(theme.renderer).toBeNull();
});

it('does not replay the failed initialization through the loop setter during candidate cleanup', async () => {
    const theme = new DisposableTheme('failed-init');
    const {
        renderer, init, loop, dispose, error,
    } = coldRenderer();
    await expect(theme.initializeRendererCandidate(renderer)).rejects.toBe(error);
    expect(renderer.initialized).toBe(false);
    expect(init).toHaveBeenCalledOnce();
    expect(loop).not.toHaveBeenCalled();
    expect(dispose).toHaveBeenCalledOnce();
});

it('reports a failing loop hook on a live renderer without losing disposal', async () => {
    const error = new Error('loop hook rejected');
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const theme = new DisposableTheme('owned');
    const renderer = {
        initialized: true,
        setAnimationLoop: vi.fn().mockRejectedValue(error),
        dispose: vi.fn().mockResolvedValue(undefined),
    };
    theme.renderer = renderer;
    await theme.disposeRenderer();
    expect(renderer.setAnimationLoop).toHaveBeenCalledWith(null);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('owned'), error);
    expect(renderer.dispose).toHaveBeenCalledOnce();
    expect(theme.renderer).toBeNull();
});
