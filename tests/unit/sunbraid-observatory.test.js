import {
    afterAll, beforeAll, describe, expect, it,
} from 'vitest';
import * as THREE from 'three/webgpu';
import { DEG } from '../../src/themes/sunbraid/sunbraid-core.js';
import { coronaState } from '../../src/themes/sunbraid/sunbraid-corona.js';
import { observatoryGeometry } from '../../src/themes/sunbraid/sunbraid-orrery.js';
import { SunbraidWorld } from '../../src/themes/sunbraid/sunbraid-world.js';

function marks(world, time) {
    const lines = new THREE.Vector4();
    const hours = new THREE.Vector4();
    const power = new THREE.Vector4();
    const accents = new THREE.Vector2();
    const live = coronaState(world, time, lines, hours, power, accents);
    return {
        live, lines: lines.toArray(), hours: hours.toArray(), power: power.toArray(), accents: accents.toArray(),
    };
}

describe('Sunbraid observatory', () => {
    const camera = new THREE.PerspectiveCamera();
    let world;
    beforeAll(() => {
        world = new SunbraidWorld({ scene: new THREE.Scene(), quality: 'Minimal', capture: true }).build();
        world.bindCamera(camera);
    });
    afterAll(() => world.dispose());

    function frame(time, width = 1440, height = 900) {
        world.setViewport(width, height, width / height);
        const sim = { time, delta: 0 };
        world.updateCamera(camera, sim);
        world.update(sim, camera);
    }

    it('decodes an indexed stone frame with three independently driven rings', () => {
        const mesh = observatoryGeometry();
        try {
            const { position, normal, aFinish } = mesh.attributes;
            expect(mesh.index.count % 3).toBe(0);
            expect(mesh.index.count / 3).toBeLessThan(7000);
            expect(mesh.index.array.every((i) => i < position.count)).toBe(true);
            expect(position.array.every(Number.isFinite)).toBe(true);
            expect(normal.count).toBe(position.count);
            expect(aFinish.count).toBe(position.count);
            const pivots = new Set();
            let worstNormal = 0;
            const v = new THREE.Vector3();
            for (let i = 0; i < position.count; i++) {
                pivots.add(Math.round(aFinish.getY(i) * 255));
                const length = v.fromBufferAttribute(normal, i).length();
                worstNormal = Math.max(worstNormal, Math.abs(length - 1));
            }
            expect(pivots).toEqual(new Set([0, 1, 2, 3]));
            expect(worstNormal).toBeLessThan(0.02);
        } finally {
            mesh.dispose();
        }
    });

    it('keeps the orbit on screen at rest, including the portrait strip above the queue', () => {
        for (const [width, height] of [[1440, 900], [1280, 720], [1024, 768], [390, 844]]) {
            for (let t = 0; t < 340; t += 11) {
                world.seek(t);
                frame(t, width, height);
                const half = Math.tan((camera.fov * DEG) / 2);
                for (const disc of [world.u.disc0, world.u.disc1, world.u.disc2]) {
                    const { x, y, z } = disc.value;
                    expect(Math.abs(x) + z).toBeLessThan(half * camera.aspect);
                    expect(Math.abs(y) + z).toBeLessThan(half);
                    if (width < height) expect((1 - (y - z) / half) / 2).toBeLessThan(0.18);
                }
            }
        }
    });

    it('can enter blue hour in clear weather without invoking game over', () => {
        world.setCaptureOverrides({ weather: 0 });
        world.seek(20);
        frame(20);
        const day = world.u.groundLit.value.length();
        expect(world.u.blue.value).toBe(0);
        world.seek(119);
        frame(119);
        expect(world.u.blue.value).toBeGreaterThan(0.99);
        expect(world.u.groundLit.value.length()).toBeLessThan(day);
        expect(world.dusk).toBe(0);
        expect(world.u.stars.value).toBe(0);
        world.setCaptureOverrides({ weather: -1 });
    });

    it('keeps overlapping strokes through a quality change, then retires them without new meshes', () => {
        world.seek(20);
        frame(20);
        const initial = [...world.root.children];
        expect(marks(world, 20).live).toBe(0);
        world.onClear({ lines: 1 });
        world.onClear({ lines: 2, cascade: 3 });
        world.onClear({ lines: 3 });
        world.onB2B(1);
        world.onSpin();
        world.onCombo(4);
        world.onCombo(0);
        world.onPerfect();
        frame(20.35);
        const shown = marks(world, 20.35);
        expect(shown.lines.every((v) => v > 0 && v < 1)).toBe(true);
        expect(shown.accents.every((v) => v > 0 && v < 1)).toBe(true);
        expect(shown.power[1]).toBeGreaterThan(0);
        expect(shown.power[2]).toBeGreaterThan(0);
        const state = world.exportSessionState();
        world.seek(20.35);
        expect(marks(world, 20.35).live).toBe(0);
        world.importSessionState(state);
        frame(20.35);
        expect(marks(world, 20.35)).toEqual(shown);
        frame(35);
        expect(marks(world, 35).live).toBe(0);
        expect(world.root.children.every((m, i) => m === initial[i])).toBe(true);
        expect(world.root.children).toHaveLength(initial.length);
    });

    it('gives a fresh dawn only to a run following sunset', () => {
        world.seek(20);
        world.onSessionStart();
        expect(marks(world, 21).power[3]).toBe(0);
        world.onGameOver();
        frame(27);
        expect(marks(world, 27).power[3]).toBe(0);
        world.onSessionStart();
        expect(marks(world, 28).power[3]).toBeGreaterThan(0);
        expect(marks(world, 34).power[3]).toBe(0);
    });
});
