/* eslint-disable import/no-unresolved, import/no-extraneous-dependencies */
// ?effect=ch6-giant&orbit=0&t=24&tilt=19&azimuth=0&distance=4.2
// Distances in giant radii. Use out=0..1 for the Earth's shadow.
import * as THREE from 'three/webgpu';
import { uniform } from 'three/tsl';
import { createRingedGiantTSL } from '../../rendering/odyssey/chapter-environments/odyssey-ringed-giant.tsl.js';

export const meta = {
    id: 'ch6-giant',
    title: 'Odyssey — the ringed giant',
    description: 'The gas giant with its three moon orbits, ring transits and eclipse.',
};

export function create({ scene, camera, params }) {
    const read = (key, fallback) => {
        const n = Number.parseFloat(params.get(key));
        return Number.isFinite(n) ? n : fallback;
    };
    const clock = uniform(0);
    const giant = createRingedGiantTSL(clock, { radius: 1 });
    const parts = [giant.surface, giant.air, giant.rings, giant.moons].map((part) => part.mesh);
    scene.add(...parts);
    giant.setOut(THREE.MathUtils.clamp(read('out', 1), 0, 1));
    const tilt = THREE.MathUtils.degToRad(read('tilt', 19));
    const azimuth = THREE.MathUtils.degToRad(read('azimuth', 0));
    const distance = Math.max(read('distance', 4.2), 1.1);
    camera.near = 0.02;
    camera.far = 200;
    camera.fov = 43;
    camera.updateProjectionMatrix();
    return {
        camera() {
            camera.position.setFromSphericalCoords(distance, Math.PI / 2 - tilt, azimuth);
            camera.lookAt(0, 0, 0);
        },
        update(time) {
            clock.value = time;
            giant.update(time);
        },
        dispose() {
            scene.remove(...parts);
            for (const part of parts) {
                part.geometry.dispose();
                part.material.dispose();
            }
        },
    };
}
