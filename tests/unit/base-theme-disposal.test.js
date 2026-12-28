import { afterEach, expect, it, vi } from 'vitest';
import {
    Group, Mesh, MeshBasicNodeMaterial, PlaneGeometry, Scene, Texture,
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
