import {
    afterAll, beforeAll, beforeEach, describe, expect, it, vi,
} from 'vitest';
import * as THREE from 'three/webgpu';
import { VerdantHillsLight } from '../../src/themes/verdant-hills/verdant-hills-light.js';
import { VerdantHillsPost } from '../../src/themes/verdant-hills/verdant-hills-post.js';
import { VERDANT_HILLS_TIERS } from '../../src/themes/verdant-hills/verdant-hills-quality.js';
import { VerdantHillsSky } from '../../src/themes/verdant-hills/verdant-hills-sky.js';

vi.setConfig({ testTimeout: 30000 });

/** A tier that marches its clouds, small enough to build in a test. */
const MARCHED = Object.freeze({ ...VERDANT_HILLS_TIERS.Minimal, cloudSteps: 8, cloudScale: 0.5 });
/** One beat of the march's pace, milliseconds (MARCH_HZ in verdant-hills-sky.js). */
const BEAT_MS = 1000 / 75;

function seededRandom(seed = 271) {
    let state = seed;
    return () => {
        state = (state * 1664525 + 1013904223) >>> 0;
        return state / 4294967296;
    };
}

/** A renderer that only counts what it is asked to draw. */
function countingRenderer(size = { width: 1920, height: 1080 }) {
    const renderer = {
        size,
        draws: 0,
        target: null,
        getDrawingBufferSize: (out) => out.set(renderer.size.width, renderer.size.height),
        getRenderTarget: () => renderer.target,
        setRenderTarget(target) {
            renderer.target = target;
        },
        render() {
            renderer.draws += 1;
        },
    };
    return renderer;
}

describe('Verdant Hills lens: the soft light keeps its own pace', () => {
    const lens = (quality, light) => new VerdantHillsPost({
        renderer: countingRenderer(),
        scene: new THREE.Scene(),
        camera: new THREE.PerspectiveCamera(),
        quality,
        light,
        samples: 0,
    });

    it('paces the light between the clouds and the bloom, and leaves the scene to every frame', () => {
        const light = new VerdantHillsLight({ tier: MARCHED, rng: seededRandom(5) });
        const post = lens('High', light);
        expect(post.shaftsNode).toBeTruthy();
        expect(post.paced.nodes).toEqual([post.shaftsNode, post.bloomNode]);
        expect(post.paced.nodes).not.toContain(post.scenePass);
        post.dispose();
        expect(post.paced).toBeNull();
        light.dispose();
    });

    it('has nothing to pace on a tier the canvas draws', () => {
        const post = lens('Low', null);
        expect(post.pipeline).toBeUndefined();
        expect(post.paced).toBeNull();
        post.dispose();
    });
});

describe('Verdant Hills sky: the march keeps its own pace', () => {
    let light;
    let sky;
    let renderer;
    let camera;
    let now;

    beforeAll(() => {
        light = new VerdantHillsLight({ tier: MARCHED, rng: seededRandom(5) });
    });

    afterAll(() => {
        sky?.dispose();
        light.dispose();
    });

    beforeEach(() => {
        sky?.dispose();
        sky = new VerdantHillsSky({ light, tier: MARCHED }).build();
        now = 1000;
        sky.clock = () => now;
        renderer = countingRenderer();
        camera = new THREE.PerspectiveCamera(40, 16 / 9, 0.3, 30000);
        camera.position.set(-20, 70, 10);
        camera.lookAt(-23, 67.5, -75);
    });

    it('marches for the first frame, then not again within a beat', () => {
        sky.render(renderer, camera);
        expect(renderer.draws).toBe(1);
        expect(sky.frame).toBe(1);
        // The march drew into its own target and handed the renderer's back.
        expect(renderer.target).toBe(null);
        for (const later of [1, 4, 9, BEAT_MS - 0.1]) {
            now = 1000 + later;
            sky.render(renderer, camera);
        }
        expect(renderer.draws).toBe(1);
        now = 1000 + BEAT_MS + 0.1;
        sky.render(renderer, camera);
        expect(renderer.draws).toBe(2);
        expect(sky.frame).toBe(2);
    });

    it('marches every frame at a display rate up to its own pace', () => {
        for (let frame = 0; frame < 30; frame += 1) {
            now = 1000 + frame * (1000 / 60);
            sky.render(renderer, camera);
        }
        expect(renderer.draws).toBe(30);
    });

    it('marches about 75 times in a second of far faster frames', () => {
        for (let frame = 0; frame < 400; frame += 1) {
            now = 1000 + frame * 2.5;
            sky.render(renderer, camera);
        }
        expect(renderer.draws).toBeGreaterThanOrEqual(66);
        expect(renderer.draws).toBeLessThanOrEqual(76);
    });

    it('lets a lens that leans keep the last march, and marches at once for one that turns far', () => {
        sky.render(renderer, camera);
        now += 1;
        // A tenth of a degree, and a hand's breadth: the mouse's lean and the camera's breath.
        camera.rotateY(THREE.MathUtils.degToRad(0.1));
        camera.position.x += 0.2;
        sky.render(renderer, camera);
        expect(renderer.draws).toBe(1);
        now += 1;
        camera.rotateY(THREE.MathUtils.degToRad(0.4));
        sky.render(renderer, camera);
        expect(renderer.draws).toBe(2);
        now += 1;
        camera.position.y += 5;
        sky.render(renderer, camera);
        expect(renderer.draws).toBe(3);
    });

    it('marches at once for a new lens or a new size', () => {
        sky.render(renderer, camera);
        now += 1;
        camera.fov = 48;
        camera.updateProjectionMatrix();
        sky.render(renderer, camera);
        expect(renderer.draws).toBe(2);
        now += 1;
        camera.aspect = 9 / 16;
        camera.updateProjectionMatrix();
        sky.render(renderer, camera);
        expect(renderer.draws).toBe(3);
        now += 1;
        renderer.size = { width: 1280, height: 720 };
        sky.render(renderer, camera);
        expect(renderer.draws).toBe(4);
        expect(sky.getDiagnostics().cloudTarget).toEqual([640, 360]);
        now += 1;
        sky.render(renderer, camera);
        expect(renderer.draws).toBe(4);
    });

    it('tells the dome where each direction lies in the picture the march took', () => {
        sky.render(renderer, camera);
        const forward = sky.uForward.value;
        const right = sky.uRight.value;
        const up = sky.uUp.value;
        // The dome's own reckoning (buildDome()), on the uniforms the march left.
        const place = (direction) => {
            const along = direction.dot(forward);
            return [
                (direction.dot(sky.uRightBack.value) / along) * 0.5 + 0.5,
                (direction.dot(sky.uUpBack.value) / along) * -0.5 + 0.5,
            ];
        };
        for (const [u, v] of [[0, 0], [1, 0], [0, 1], [1, 1], [0.5, 0.5], [0.13, 0.82], [0.9, 0.31]]) {
            // The ray the march follows through (u, v) of its picture (buildMarch()).
            const ray = forward.clone().addScaledVector(right, u * 2 - 1).addScaledVector(up, 1 - v * 2).normalize();
            const [x, y] = place(ray);
            expect(x).toBeCloseTo(u, 6);
            expect(y).toBeCloseTo(v, 6);
        }
        // A lens that has leaned since still finds each direction where the march drew it.
        const before = place(new THREE.Vector3(-0.05, 0.2, -1).normalize());
        now += 1;
        camera.rotateY(THREE.MathUtils.degToRad(0.1));
        sky.render(renderer, camera);
        expect(renderer.draws).toBe(1);
        expect(place(new THREE.Vector3(-0.05, 0.2, -1).normalize())).toEqual(before);
    });

    it('draws nothing of its own on a tier that does not march', () => {
        const flat = new VerdantHillsSky({ light, tier: { ...MARCHED, cloudSteps: 0 } }).build();
        flat.clock = () => now;
        flat.render(renderer, camera);
        expect(renderer.draws).toBe(0);
        expect(flat.getDiagnostics().cloudTarget).toBe(null);
        flat.dispose();
    });
});
