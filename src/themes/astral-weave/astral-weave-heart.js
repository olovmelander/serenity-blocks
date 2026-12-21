/**
 * The heart stone. Blender's convex hull of four octagonal courses and two tips.
 * The shoulder and pavilion are half a facet out of phase with the double girdle.
 * Keep the small indexed cut inline so warmup never waits for a model request.
 */
import * as THREE from 'three/webgpu';
import {
    Fn, abs, attribute, dot, exp, float, fwidth, max, min, mix, normalView,
    positionGeometry, sin, smoothstep, vec3, vec4, vertexStage,
} from 'three/tsl';
import { awFxMaterial } from './astral-weave-tsl.js';

const CUT = [
    0, 1.12, 0, 0, -1.34, 0,
    0.16264, 0.62, 0.392649, 0.392649, 0.62, 0.16264,
    0.392649, 0.62, -0.16264, 0.16264, 0.62, -0.392649,
    -0.16264, 0.62, -0.392649, -0.392649, 0.62, -0.16264,
    -0.392649, 0.62, 0.16264, -0.16264, 0.62, 0.392649,
    0, 0.185, 0.703, 0.497096, 0.185, 0.497096,
    0.703, 0.185, 0, 0.497096, 0.185, -0.497096,
    0, 0.185, -0.703, -0.497096, 0.185, -0.497096,
    -0.703, 0.185, 0, -0.497096, 0.185, 0.497096,
    0, 0.116, 0.701, 0.495682, 0.116, 0.495682,
    0.701, 0.116, 0, 0.495682, 0.116, -0.495682,
    0, 0.116, -0.701, -0.495682, 0.116, -0.495682,
    -0.701, 0.116, 0, -0.495682, 0.116, 0.495682,
    0.195169, -0.39, 0.471179, 0.471179, -0.39, 0.195169,
    0.471179, -0.39, -0.195169, 0.195169, -0.39, -0.471179,
    -0.195169, -0.39, -0.471179, -0.471179, -0.39, -0.195169,
    -0.471179, -0.39, 0.195169, -0.195169, -0.39, 0.471179,
];
const TRIANGLES = [
    15, 23, 16, 23, 24, 16, 24, 25, 16, 25, 17, 16, 17, 8, 16, 8, 7, 16,
    7, 15, 16, 7, 6, 15, 6, 14, 15, 14, 23, 15, 14, 22, 23, 22, 30, 23,
    30, 31, 23, 31, 24, 23, 31, 32, 24, 32, 25, 24, 18, 10, 25, 10, 17, 25,
    32, 33, 25, 33, 18, 25, 10, 9, 17, 9, 8, 17, 9, 0, 8, 0, 7, 8,
    0, 6, 7, 0, 5, 6, 5, 14, 6, 5, 13, 14, 13, 21, 14, 21, 22, 14,
    21, 29, 22, 29, 30, 22, 1, 31, 30, 29, 1, 30, 1, 32, 31, 1, 33, 32,
    19, 10, 18, 33, 26, 18, 26, 19, 18, 11, 2, 10, 2, 9, 10, 19, 11, 10,
    1, 26, 33, 2, 0, 9, 3, 4, 0, 4, 5, 0, 2, 3, 0, 4, 13, 5,
    4, 12, 13, 12, 21, 13, 12, 20, 21, 20, 28, 21, 28, 29, 21, 28, 1, 29,
    28, 27, 1, 27, 26, 1, 20, 12, 19, 12, 11, 19, 26, 27, 19, 27, 20, 19,
    12, 3, 11, 3, 2, 11, 12, 4, 3, 27, 28, 20,
];

function stoneGeometry() {
    const geometry = new THREE.BufferGeometry();
    const corners = new Float32Array(TRIANGLES.length * 3);
    const barycentric = new Float32Array(corners.length);
    TRIANGLES.forEach((v, i) => {
        for (let j = 0; j < 3; j++) corners[i * 3 + j] = CUT[v * 3 + j];
        barycentric[i * 3 + (i % 3)] = 1;
    });
    geometry.setAttribute('position', new THREE.BufferAttribute(corners, 3));
    geometry.setAttribute('barycentric', new THREE.BufferAttribute(barycentric, 3));
    geometry.computeVertexNormals();
    return geometry;
}

export function createHeart(shared) {
    const {
        uRun, uHeat, uCore, uFade, uMood,
    } = shared;
    const geometry = stoneGeometry();
    const material = awFxMaterial('astral-weave-star-sapphire');
    // Convex and front-facing only. The stone occludes even the brightest crossing thread.
    material.side = THREE.FrontSide;
    material.premultipliedAlpha = true;
    material.outputNode = Fn(() => {
        const p = vertexStage(positionGeometry).toVar();
        const n = normalView.toVar();
        const b = attribute('barycentric', 'vec3').toVar();
        const d = b.div(max(fwidth(b), vec3(0.0001)));
        const edge = float(1).sub(smoothstep(0.0, 0.85, min(min(d.x, d.y), d.z)));
        // Two coloured softboxes, a moving reflected strip and the inverted reflection
        // from the pavilion. A dark facet between each pair keeps the cut legible.
        const yaw = sin(uRun.mul(0.31)).mul(0.29);
        const facing = dot(n, vec3(0.68, 0.48, 0.55)).toVar();
        const window = exp(facing.sub(yaw).sub(0.64).pow2().mul(-64));
        const cutLight = dot(n, vec3(-0.61, 0.52, 0.59)).toVar();
        const split = p.y.mul(1.7).sub(p.x.mul(n.x.mul(1.4).add(0.45))).add(n.y.mul(2.3)).add(yaw);
        const caustic = abs(sin(split.mul(2.6))).toVar();
        const ray = exp(caustic.mul(-8));
        const tint = mix(vec3(0.96, 0.012, 0.29), vec3(0.018, 0.77, 1.0), smoothstep(-0.36, 0.38, n.x));
        const hue = mix(tint, vec3(1.0, 0.39, 0.075), uHeat.mul(0.56).mul(shared.uPearl.oneMinus()));
        const reflection = smoothstep(0.31, 0.91, cutLight).mul(0.6).add(window.mul(1.25));
        const fire = hue.mul(reflection.add(0.032).add(ray.mul(0.56)))
            .add(uMood.glow.mul(n.z.pow2()).mul(caustic).mul(0.11));
        const belt = float(1).sub(smoothstep(0.02, 0.046, abs(p.y.sub(0.15))));
        const shine = edge.mul(reflection.mul(0.38).add(0.16)).add(belt.mul(0.65))
            .add(exp(cutLight.sub(0.88).sub(yaw).pow2().mul(-260)).mul(1.95));
        const light = fire.add(vec3(1.0, 0.82, 0.59).mul(shine)).mul(uCore.mul(0.33).add(0.83));
        return vec4(light.mul(uFade), uFade);
    })();
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = material.name;
    mesh.frustumCulled = false;
    mesh.renderOrder = 25;
    return {
        mesh,
        update(time, seat, calm) {
            mesh.position.set(seat.x, seat.y, -0.22);
            mesh.scale.setScalar(0.111 * seat.z);
            mesh.rotation.set(
                0.13 + Math.sin(time * 0.23) * 0.17 * calm,
                time * 0.19 * calm,
                Math.sin(time * 0.14) * 0.14 * calm - 0.06,
            );
        },
        dispose() { geometry.dispose(); material.dispose(); },
    };
}
