/**
 * Spring — the fall's spray in a map of its own (spring-mist.js, MIST_MAP): over a multisampled
 * scene the post chain draws the puffs into a half-size map, and the scene lays the map over
 * itself in one layer.
 */
import {
    describe, expect, it, vi,
} from 'vitest';
import * as THREE from 'three/webgpu';
import { build, unassignedReads } from './helpers/tsl-node-build.js';
import { MIST_MAP, Mist } from '../../src/themes/spring/spring-mist.js';
import { POST_LOOK, SpringPost } from '../../src/themes/spring/spring-post.js';
import { bakeNoise, createNoiseTexture, createUniforms } from '../../src/themes/spring/spring-tsl.js';

const BACKENDS = [['WGSL', THREE.WGSLNodeBuilder], ['GLSL', THREE.GLSLNodeBuilder]];

const makeMist = (count = 24) => new Mist(createUniforms(), { noise: createNoiseTexture(bakeNoise()) }, count);

/** A scene pass's depth as the map's puffs are handed it. */
const sceneDepth = () => {
    const target = new THREE.RenderTarget(64, 64, { samples: 4, depthTexture: new THREE.DepthTexture(64, 64) });
    return target.depthTexture;
};

describe('spring mist: in the scene, or in a map of its own', () => {
    it('draws its puffs in the scene until it is told to use a map', () => {
        const mist = makeMist();
        expect(mist.mesh.name).toBe('SpringMist');
        // (Not a group: a group's own order would re-sort what it holds.)
        expect(mist.mesh.isGroup).not.toBe(true);
        expect(mist.mesh.children).toEqual([mist.puffs]);
        expect(mist.puffs.material).toBe(mist.material);
        expect(mist.puffs.material.depthTest).toBe(true);
        expect(mist.puffs.renderOrder).toBe(28);
        expect(mist.map).toBeNull();
        expect(mist.mapDrawn).toBe(true); // nothing to wait for
        mist.dispose();
    });

    it('moves the puffs into the map and lays the map over the scene in their place', () => {
        const mist = makeMist();
        mist.useMap(sceneDepth());
        const { map } = mist;
        expect(map.scene.children).toEqual([mist.puffs]);
        expect(mist.mesh.children).toEqual([map.quad]);
        // The map takes the puffs' place in the scene's order: after the bow, under the motes.
        expect(map.quad.renderOrder).toBe(28);
        // The puffs are hidden by the scene's depth in their shader: the map has no depth buffer.
        expect(mist.puffs.material).toBe(map.material);
        expect(map.material.depthTest).toBe(false);
        expect(map.target.depthBuffer).toBe(false);
        expect(map.target.samples).toBe(0);
        // The map holds colour times cover: laid over the scene as it is.
        expect(map.over.premultipliedAlpha).toBe(true);
        expect(map.over.transparent).toBe(true);
        expect(map.over.depthTest).toBe(false);
        expect(map.over.depthWrite).toBe(false);
        expect(mist.mapDrawn).toBe(false);
        mist.useMap(sceneDepth()); // a second call changes nothing
        expect(mist.map).toBe(map);
        mist.dispose();
    });

    it('sizes the map to its share of the drawing buffer', () => {
        const mist = makeMist();
        mist.setMapSize(1964, 1227); // no map: nothing to size
        mist.useMap(sceneDepth());
        mist.setMapSize(1964, 1227);
        expect(mist.map.target.width).toBe(Math.round(1964 * MIST_MAP.scale));
        expect(mist.map.target.height).toBe(Math.round(1227 * MIST_MAP.scale));
        mist.setMapSize(1, 1);
        expect(mist.map.target.width).toBe(1);
        expect(MIST_MAP.scale).toBeLessThanOrEqual(0.5);
        mist.dispose();
    });

    it('draws the map over nothing and gives the renderer back as it was', () => {
        const mist = makeMist();
        mist.useMap(sceneDepth());
        const state = {
            target: 'canvas', colour: new THREE.Color(0.2, 0.4, 0.6), alpha: 1, autoClear: false,
        };
        const drawn = [];
        const renderer = {
            getRenderTarget: () => state.target,
            setRenderTarget: (target) => { state.target = target; },
            getClearAlpha: () => state.alpha,
            getClearColor: (out) => out.copy(state.colour),
            setClearColor: (colour, alpha) => {
                state.colour = new THREE.Color(colour);
                state.alpha = alpha;
            },
            get autoClear() { return state.autoClear; },
            set autoClear(value) { state.autoClear = value; },
            render: (scene, camera) => drawn.push({
                scene, camera, target: state.target, alpha: state.alpha, autoClear: state.autoClear,
            }),
        };
        const camera = new THREE.PerspectiveCamera();
        mist.renderMap(renderer, camera);
        expect(drawn).toEqual([{
            scene: mist.map.scene, camera, target: mist.map.target, alpha: 0, autoClear: true,
        }]);
        expect(mist.mapDrawn).toBe(true);
        expect(state.target).toBe('canvas');
        expect(state.alpha).toBe(1);
        expect(state.autoClear).toBe(false);
        expect(state.colour.getHex()).toBe(new THREE.Color(0.2, 0.4, 0.6).getHex());
        // A hidden part draws no map.
        mist.mesh.visible = false;
        mist.renderMap(renderer, camera);
        expect(drawn).toHaveLength(1);
        mist.dispose();
    });

    it('puts the puffs back in the scene when the map is dropped', () => {
        const mist = makeMist();
        mist.useMap(sceneDepth());
        const { map } = mist;
        const released = [
            vi.spyOn(map.target, 'dispose'), vi.spyOn(map.material, 'dispose'), vi.spyOn(map.over, 'dispose'),
            vi.spyOn(map.geometry, 'dispose'),
        ];
        mist.dropMap();
        expect(mist.map).toBeNull();
        expect(mist.mesh.children).toEqual([mist.puffs]);
        expect(mist.puffs.material).toBe(mist.material);
        for (const spy of released) expect(spy).toHaveBeenCalledTimes(1);
        mist.dropMap(); // nothing left to drop
        mist.dispose();
    });

    it.each(BACKENDS)('%s: the puffs in the map read the scene\'s depth, the puffs in the scene do not', (
        name,
        Builder,
    ) => {
        const mist = makeMist();
        const direct = build(Builder, mist.puffs);
        expect(direct.thrown, String(direct.thrown)).toBeUndefined();
        expect(direct.heard).toEqual([]);
        expect(direct.fragment).not.toContain('spMistDepth');
        mist.useMap(sceneDepth());
        const mapped = build(Builder, mist.puffs);
        expect(mapped.thrown, String(mapped.thrown)).toBeUndefined();
        expect(mapped.heard).toEqual([]);
        expect(mapped.vertex).toContain('spMistDepth');
        expect(mapped.fragment).toContain('spMistDepth');
        if (name === 'WGSL') {
            // The scene's depth is loaded at the pixel, never filtered.
            expect(mapped.fragment).toContain('textureLoad(');
            expect(direct.fragment).not.toContain('textureLoad(');
            expect(unassignedReads(mapped.fragment)).toEqual([]);
        }
        const over = build(Builder, mist.map.quad);
        expect(over.thrown, String(over.thrown)).toBeUndefined();
        expect(over.heard).toEqual([]);
        expect(over.fragment).toMatch(/discard/);
        mist.dispose();
    });
});

describe('spring post: the spray\'s map over a multisampled scene', () => {
    const make = (samples, mist) => {
        // (No device: the chain's nodes are built here, never drawn.)
        const renderer = { getDrawingBufferSize: (size) => size.set(1280, 720) };
        const camera = new THREE.PerspectiveCamera(40, 16 / 9, 0.1, 100);
        const post = new SpringPost(renderer, new THREE.Scene(), camera, { look: POST_LOOK.High, samples, mist });
        return { post, camera, renderer };
    };

    it('uses the map only where the scene is multisampled', () => {
        const single = makeMist();
        const plain = make(0, single);
        expect(plain.post.mist).toBeNull();
        expect(single.map).toBeNull();
        plain.post.dispose();
        single.dispose();

        const mist = makeMist();
        const { post } = make(4, mist);
        expect(post.mist).toBe(mist);
        expect(mist.map).toBeTruthy();
        // Tested against the scene pass's own depth, sized to the drawing buffer.
        expect(mist.map.target.width).toBe(Math.round(1280 * MIST_MAP.scale));
        expect(mist.map.target.height).toBe(Math.round(720 * MIST_MAP.scale));
        post.setSize(800, 600, 1600, 1200);
        expect(mist.map.target.width).toBe(Math.round(1600 * MIST_MAP.scale));
        // The chain going away leaves the puffs in the scene.
        post.dispose();
        expect(mist.map).toBeNull();
        expect(mist.mesh.children).toEqual([mist.puffs]);
        mist.dispose();
    });

    it('draws the map after the scene the first time, then before it and only on a paced frame', () => {
        const mist = makeMist();
        const { post, camera, renderer } = make(4, mist);
        const order = [];
        post.pipeline.render = () => order.push('scene');
        vi.spyOn(mist, 'renderMap').mockImplementation((r, c) => {
            expect(r).toBe(renderer);
            expect(c).toBe(camera);
            mist.map.drawn = true;
            order.push('map');
        });
        const begin = vi.spyOn(post.paced, 'begin');
        begin.mockReturnValue(true);
        post.render();
        expect(order).toEqual(['scene', 'map']);
        post.render();
        expect(order).toEqual(['scene', 'map', 'map', 'scene']);
        begin.mockReturnValue(false); // a frame between two paced ones keeps the map it has
        post.render();
        expect(order).toEqual(['scene', 'map', 'map', 'scene', 'scene']);
        // The first drawing does not wait for a paced frame.
        mist.map.drawn = false;
        post.render();
        expect(order.slice(-2)).toEqual(['scene', 'map']);
        post.dispose();
        mist.dispose();
    });
});
